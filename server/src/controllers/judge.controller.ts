import { Request, Response } from "express";
import prisma from "../config/database.ts";
import { sendSuccess, AppError } from "../utils/response.ts";
import { createJudgeEvaluationSchema } from "../validators/index.ts";
import {
  assertJudgeAssignedToProblem,
  assertJudgeAssignedToSubmission,
} from "../services/assignment.service.ts";

export interface CriterionRubricItem {
  key: string;
  criterion: string;
  weight: number; // percentage e.g. 20
  maxScore: number;
}

const DEFAULT_JUDGING_CRITERIA: CriterionRubricItem[] = [
  { key: "codeQuality", criterion: "Code Quality", weight: 20, maxScore: 100 },
  { key: "requirementFulfilment", criterion: "Requirement Fulfilment", weight: 30, maxScore: 100 },
  { key: "innovation", criterion: "Innovation", weight: 15, maxScore: 100 },
  { key: "functionality", criterion: "Functionality", weight: 20, maxScore: 100 },
  { key: "documentation", criterion: "Documentation", weight: 10, maxScore: 100 },
  { key: "presentation", criterion: "Presentation", weight: 5, maxScore: 100 },
];

async function resolveHackathonCriteria(hackathonId?: string | null): Promise<CriterionRubricItem[]> {
  try {
    const config = await prisma.scoringConfig.findFirst({
      where: hackathonId ? { hackathonId } : { id: "default" },
    });
    if (config && config.weights && typeof config.weights === "object") {
      const weightsObj = config.weights as Record<string, number>;
      const entries = Object.entries(weightsObj).filter(([, w]) => typeof w === "number" && w > 0);
      if (entries.length > 0) {
        const labelMap: Record<string, string> = {
          FUNCTIONAL: "Requirement Fulfilment",
          TECHNICAL: "Code Quality",
          SECURITY: "Security & Architecture",
          PERFORMANCE: "Functionality & Runtime",
          UI_UX: "Presentation & UI/UX",
          DOCUMENTATION: "Documentation",
          INNOVATION: "Innovation",
        };
        return entries.map(([key, weight]) => ({
          key,
          criterion: labelMap[key] || key,
          weight: weight <= 1 ? Math.round(weight * 100) : Math.round(weight),
          maxScore: 100,
        }));
      }
    }
  } catch {
    // Fallback to default rubric
  }
  return DEFAULT_JUDGING_CRITERIA;
}

/**
 * GET /api/v1/judge/my-problems
 * Returns only problem statements assigned to the logged-in judge, plus metrics.
 */
export async function getMyAssignedProblems(req: Request, res: Response) {
  const userId = req.user?.id;
  const userRole = req.user?.role;
  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  const targetJudgeId =
    (userRole === "ADMIN" || userRole === "ORGANIZER") && typeof req.query.judgeUserId === "string"
      ? req.query.judgeUserId
      : userId;

  const assignments = await prisma.problemJudgeAssignment.findMany({
    where: { judgeUserId: targetJudgeId },
    include: {
      hackathon: { select: { id: true, name: true, status: true } },
      problem: {
        include: {
          submissions: {
            select: {
              id: true,
              status: true,
              judgeEvaluations: {
                where: { judgeUserId: targetJudgeId },
                select: { id: true, status: true, weightedTotal: true, submittedAt: true },
              },
            },
          },
        },
      },
    },
    orderBy: { problem: { code: "asc" } },
  });

  let totalAssignedSubmissions = 0;
  let completedEvaluations = 0;

  const assignedProblems = assignments.map((a) => {
    const subs = a.problem.submissions;
    const total = subs.length;
    const completed = subs.filter((s) =>
      s.judgeEvaluations.some((je) => je.status === "SUBMITTED")
    ).length;
    const pending = Math.max(0, total - completed);
    const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    totalAssignedSubmissions += total;
    completedEvaluations += completed;

    return {
      assignmentId: a.id,
      hackathonId: a.hackathonId,
      hackathonName: a.hackathon.name,
      assignmentStatus: a.status,
      assignedAt: a.assignedAt,
      problem: {
        id: a.problem.id,
        code: a.problem.code,
        title: a.problem.title,
        description: a.problem.description,
        category: a.problem.category,
        difficulty: a.problem.difficulty,
      },
      metrics: {
        totalSubmissions: total,
        pendingSubmissions: pending,
        completedSubmissions: completed,
        progressPct,
      },
    };
  });

  return sendSuccess(res, {
    metrics: {
      assignedProblemsCount: assignedProblems.length,
      totalAssignedSubmissions,
      pendingEvaluations: Math.max(0, totalAssignedSubmissions - completedEvaluations),
      completedEvaluations,
    },
    assignedProblems,
  });
}

/**
 * GET /api/v1/judge/problems/:problemId/submissions
 * Returns submissions belonging to the problem statement.
 * Enforces assignment authorization (HTTP 403 if judge is not assigned).
 */
export async function getProblemSubmissionsForJudge(req: Request, res: Response) {
  const problemId = Array.isArray(req.params.problemId) ? req.params.problemId[0] : req.params.problemId;
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  await assertJudgeAssignedToProblem(userId, userRole, problemId);

  const problem = await prisma.problem.findUnique({
    where: { id: problemId },
    include: {
      requirements: { orderBy: { code: "asc" } },
    },
  });

  if (!problem) {
    throw new AppError("Problem statement not found", 404);
  }

  const submissions = await prisma.submission.findMany({
    where: { problemId },
    orderBy: { submittedAt: "desc" },
    include: {
      team: { select: { id: true, name: true, hackathonId: true } },
      evaluationSessions: {
        orderBy: { startedAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          isSimulated: true,
          progress: true,
          startedAt: true,
          completedAt: true,
        },
      },
      judgeEvaluations: {
        where: userRole === "JUDGE" ? { judgeUserId: userId } : undefined,
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          weightedTotal: true,
          submittedAt: true,
          updatedAt: true,
        },
      },
    },
  });

  return sendSuccess(res, {
    problem,
    submissions: submissions.map((s) => ({
      id: s.id,
      projectName: s.projectName || `${s.team.name} Submission`,
      projectDescription: s.projectDescription,
      repositoryUrl: s.githubUrl || s.repositoryUrl,
      branch: s.branch,
      language: s.language,
      framework: s.framework,
      ingestionStatus: s.ingestionStatus,
      status: s.status,
      submittedAt: s.submittedAt,
      team: s.team,
      latestSession: s.evaluationSessions[0] || null,
      judgeEvaluation: s.judgeEvaluations[0] || null,
    })),
  });
}

/**
 * GET /api/v1/judge/evaluations/:submissionId
 * Get judging rubric criteria, existing draft/submitted JudgeEvaluation, and latest AI EvaluationSession.
 */
export async function getJudgeEvaluationForm(req: Request, res: Response) {
  const submissionId = Array.isArray(req.params.submissionId)
    ? req.params.submissionId[0]
    : req.params.submissionId;
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  const submission = await assertJudgeAssignedToSubmission(userId, userRole, submissionId);

  const [criteria, existingEval, latestSession] = await Promise.all([
    resolveHackathonCriteria(submission.team?.hackathonId),
    prisma.judgeEvaluation.findFirst({
      where:
        userRole === "JUDGE"
          ? { submissionId, judgeUserId: userId }
          : { submissionId },
      orderBy: { updatedAt: "desc" },
      include: {
        judge: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.evaluationSession.findFirst({
      where: { submissionId },
      orderBy: { startedAt: "desc" },
      include: {
        requirementEvaluations: { orderBy: { createdAt: "asc" } },
      },
    }),
  ]);

  return sendSuccess(res, {
    submission: {
      id: submission.id,
      projectName: submission.projectName,
      repositoryUrl: submission.githubUrl || submission.repositoryUrl,
      teamName: submission.team?.name,
      hackathonId: submission.team?.hackathonId,
      problem: {
        id: submission.problem.id,
        code: submission.problem.code,
        title: submission.problem.title,
      },
    },
    criteria,
    judgeEvaluation: existingEval,
    latestSession,
  });
}

/**
 * POST /api/v1/judge/evaluations/:submissionId
 * Save Draft or Submit Final Evaluation with server-side weighted score calculation.
 */
export async function saveJudgeEvaluationForm(req: Request, res: Response) {
  const submissionId = Array.isArray(req.params.submissionId)
    ? req.params.submissionId[0]
    : req.params.submissionId;
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  const submission = await assertJudgeAssignedToSubmission(userId, userRole, submissionId, true);

  const { action, sessionId, criteriaScores, overallComments } = req.body;
  if (!Array.isArray(criteriaScores) || criteriaScores.length === 0) {
    throw new AppError("criteriaScores array is required", 400);
  }

  const existing = await prisma.judgeEvaluation.findUnique({
    where: {
      submissionId_judgeUserId: {
        submissionId,
        judgeUserId: userId,
      },
    },
  });

  if (existing && existing.status === "SUBMITTED") {
    throw new AppError(
      "Final evaluation has already been submitted. An authorized organizer must reopen it before changes can be made.",
      409
    );
  }

  // Normalize & compute weighted score:
  // Final Score = Sum of ((score / maxScore) * 100 * (weight / 100))
  const totalWeight = criteriaScores.reduce((acc: number, c: any) => acc + Number(c.weight || 0), 0);
  const weightScale = totalWeight > 0 ? 100 / totalWeight : 1;

  let weightedTotal = 0;
  const sanitizedCriteria = criteriaScores.map((c: any) => {
    const maxScore = Math.max(1, Number(c.maxScore || 100));
    const score = Math.min(maxScore, Math.max(0, Number(c.score || 0)));
    const weight = Math.max(0, Number(c.weight || 0));
    const normalizedPct = (score / maxScore) * 100;
    weightedTotal += normalizedPct * ((weight * weightScale) / 100);

    return {
      key: String(c.key || c.criterion),
      criterion: String(c.criterion),
      weight,
      maxScore,
      score,
      comment: c.comment ? String(c.comment) : "",
      aiObservation: c.aiObservation ? String(c.aiObservation) : "",
    };
  });

  weightedTotal = Math.round(weightedTotal * 100) / 100;
  const isFinalSubmit = action === "SUBMIT";

  const savedEval = await prisma.judgeEvaluation.upsert({
    where: {
      submissionId_judgeUserId: {
        submissionId,
        judgeUserId: userId,
      },
    },
    create: {
      submissionId,
      problemId: submission.problemId,
      hackathonId: submission.team?.hackathonId || null,
      judgeUserId: userId,
      sessionId: sessionId || null,
      status: isFinalSubmit ? "SUBMITTED" : "DRAFT",
      criteriaScores: sanitizedCriteria as any,
      weightedTotal,
      overallComments: overallComments || null,
      submittedAt: isFinalSubmit ? new Date() : null,
    },
    update: {
      sessionId: sessionId || existing?.sessionId || null,
      status: isFinalSubmit ? "SUBMITTED" : "DRAFT",
      criteriaScores: sanitizedCriteria as any,
      weightedTotal,
      overallComments: overallComments || null,
      submittedAt: isFinalSubmit ? new Date() : existing?.submittedAt || null,
    },
    include: {
      judge: { select: { id: true, name: true, email: true } },
    },
  });

  if (isFinalSubmit) {
    // Update Submission composite score & status
    await prisma.submission.update({
      where: { id: submissionId },
      data: {
        overallScore: weightedTotal,
        status: "ANALYZED",
      },
    });

    // Check if all submissions for this problem are now completed
    const problemSubs = await prisma.submission.findMany({
      where: { problemId: submission.problemId },
      select: {
        id: true,
        judgeEvaluations: {
          where: { status: "SUBMITTED" },
          select: { id: true },
        },
      },
    });

    const allCompleted =
      problemSubs.length > 0 &&
      problemSubs.every((s) => s.judgeEvaluations.length > 0);

    await prisma.problemJudgeAssignment.updateMany({
      where: { problemId: submission.problemId },
      data: { status: allCompleted ? "COMPLETED" : "IN_PROGRESS" },
    });

    await prisma.activityLog.create({
      data: {
        userId,
        action: "JUDGE_FINAL_EVALUATION_SUBMITTED",
        entity: "JudgeEvaluation",
        entityId: savedEval.id,
        metadata: { submissionId, problemId: submission.problemId, weightedTotal },
      },
    });
  }

  return sendSuccess(
    res,
    { evaluation: savedEval },
    isFinalSubmit ? "Final evaluation submitted successfully" : "Evaluation draft saved",
    isFinalSubmit ? 201 : 200
  );
}

/**
 * POST /api/v1/judge/evaluations/:evaluationId/reopen
 * Organizer/Admin only: reopen a submitted evaluation so the judge can revise it.
 */
export async function reopenJudgeEvaluation(req: Request, res: Response) {
  const evaluationId = Array.isArray(req.params.evaluationId)
    ? req.params.evaluationId[0]
    : req.params.evaluationId;
  const userId = req.user?.id;

  const existing = await prisma.judgeEvaluation.findUnique({
    where: { id: evaluationId },
  });

  if (!existing) {
    throw new AppError("Evaluation record not found", 404);
  }

  const reopened = await prisma.judgeEvaluation.update({
    where: { id: evaluationId },
    data: {
      status: "REOPENED",
      reopenedAt: new Date(),
      reopenedBy: userId || null,
    },
  });

  await prisma.problemJudgeAssignment.updateMany({
    where: { problemId: existing.problemId },
    data: { status: "IN_PROGRESS" },
  });

  return sendSuccess(res, { evaluation: reopened }, "Evaluation reopened for revision");
}

/**
 * Submit judge manual score and rubric feedback
 */
export async function submitJudgeEvaluation(req: Request, res: Response) {
  const validated = createJudgeEvaluationSchema.parse(req.body);
  const userId = req.user?.id;

  if (!userId) {
    throw new AppError("Authentication required", 401);
  }

  // Enforce judge assignment authorization if caller is JUDGE
  await assertJudgeAssignedToSubmission(
    userId,
    req.user?.role || "JUDGE",
    validated.submissionId,
    true
  );

  // Check submission exists
  const submission = await prisma.submission.findUnique({
    where: { id: validated.submissionId },
  });

  if (!submission) {
    throw new AppError("Submission not found", 404);
  }

  // Upsert judge score
  const scoreRecord = await prisma.judgeScore.upsert({
    where: {
      userId_submissionId_dimension: {
        userId,
        submissionId: validated.submissionId,
        dimension: "TECHNICAL",
      },
    },
    update: {
      score: validated.scoreOverall,
      comment: validated.feedback || null,
    },
    create: {
      userId,
      submissionId: validated.submissionId,
      dimension: "TECHNICAL",
      score: validated.scoreOverall,
      comment: validated.feedback || null,
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  // Update submission composite score
  const updatedSubmission = await prisma.submission.update({
    where: { id: validated.submissionId },
    data: {
      overallScore: validated.scoreOverall,
      status: "ANALYZED",
    },
  });

  return sendSuccess(
    res,
    { evaluation: scoreRecord, updatedOverallScore: updatedSubmission.overallScore },
    "Judge evaluation submitted successfully",
    201
  );
}

/**
 * Get all judge evaluations for a submission
 */
export async function getEvaluationsBySubmission(req: Request, res: Response) {
  const submissionId = Array.isArray(req.params.submissionId) ? req.params.submissionId[0] : req.params.submissionId;

  const evaluations = await prisma.judgeScore.findMany({
    where: { submissionId },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return sendSuccess(res, { evaluations });
}
