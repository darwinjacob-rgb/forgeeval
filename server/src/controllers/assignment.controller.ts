import { Request, Response } from "express";
import prisma from "../config/database.ts";
import { sendSuccess, AppError } from "../utils/response.ts";

/**
 * GET /api/v1/assignments/overview
 * Organizer/Admin view of all problem statements, judges, assignments, and evaluation counts.
 */
export async function getAssignmentOverview(req: Request, res: Response) {
  const hackathonIdParam = typeof req.query.hackathonId === "string" ? req.query.hackathonId : undefined;

  const [hackathons, judges] = await Promise.all([
    prisma.hackathon.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, status: true, startDate: true, endDate: true },
    }),
    prisma.user.findMany({
      where: { role: "JUDGE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        avatar: true,
        _count: { select: { problemAssignments: true } },
      },
    }),
  ]);

  const selectedHackathonId = hackathonIdParam || hackathons[0]?.id || null;

  // Fetch problems (if hackathon selected, include linked problems or all problems if none linked)
  let problems = await prisma.problem.findMany({
    where: selectedHackathonId
      ? {
          OR: [
            { hackathons: { some: { hackathonId: selectedHackathonId } } },
            { hackathons: { none: {} } },
          ],
        }
      : undefined,
    orderBy: { code: "asc" },
    include: {
      judgeAssignments: {
        where: selectedHackathonId ? { hackathonId: selectedHackathonId } : undefined,
        include: {
          judge: { select: { id: true, name: true, email: true, avatar: true } },
        },
      },
      submissions: {
        select: {
          id: true,
          status: true,
          judgeEvaluations: {
            select: { id: true, status: true, judgeUserId: true },
          },
          evaluationSessions: {
            select: { id: true, status: true },
            orderBy: { startedAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });

  const formattedProblems = problems.map((p) => {
    const assignment = p.judgeAssignments[0] || null;
    const totalSubmissions = p.submissions.length;

    const completedEvaluations = p.submissions.filter((sub) =>
      sub.judgeEvaluations.some((je) => je.status === "SUBMITTED")
    ).length;

    const inProgressEvaluations = p.submissions.filter(
      (sub) =>
        !sub.judgeEvaluations.some((je) => je.status === "SUBMITTED") &&
        (sub.judgeEvaluations.some((je) => je.status === "DRAFT" || je.status === "REOPENED") ||
          sub.evaluationSessions.length > 0)
    ).length;

    const pendingEvaluations = Math.max(0, totalSubmissions - completedEvaluations);

    let assignmentStatus: "Unassigned" | "Assigned" | "Evaluation In Progress" | "Completed" = "Unassigned";
    if (assignment) {
      if (totalSubmissions > 0 && completedEvaluations === totalSubmissions) {
        assignmentStatus = "Completed";
      } else if (inProgressEvaluations > 0 || completedEvaluations > 0 || assignment.status === "IN_PROGRESS") {
        assignmentStatus = "Evaluation In Progress";
      } else {
        assignmentStatus = "Assigned";
      }
    }

    return {
      id: p.id,
      code: p.code,
      title: p.title,
      description: p.description,
      category: p.category,
      difficulty: p.difficulty,
      assignment: assignment
        ? {
            id: assignment.id,
            hackathonId: assignment.hackathonId,
            judgeUserId: assignment.judgeUserId,
            judge: assignment.judge,
            status: assignment.status,
            assignedAt: assignment.assignedAt,
          }
        : null,
      assignmentStatus,
      metrics: {
        totalSubmissions,
        pendingEvaluations,
        completedEvaluations,
      },
    };
  });

  return sendSuccess(res, {
    hackathons,
    selectedHackathonId,
    judges: judges.map((j) => ({
      id: j.id,
      name: j.name,
      email: j.email,
      avatar: j.avatar,
      assignedCount: j._count.problemAssignments,
    })),
    problems: formattedProblems,
  });
}

/**
 * POST /api/v1/assignments
 * Assign or reassign a judge to a problem statement within a hackathon.
 * Enforces one active judge per problem statement per hackathon.
 */
export async function assignJudgeToProblem(req: Request, res: Response) {
  const { hackathonId, problemId, judgeUserId } = req.body;

  if (!problemId || !judgeUserId) {
    throw new AppError("problemId and judgeUserId are required", 400);
  }

  let resolvedHackathonId = hackathonId;
  if (!resolvedHackathonId) {
    const firstHackathon = await prisma.hackathon.findFirst({
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (!firstHackathon) {
      throw new AppError("No hackathon found. Please create a hackathon first.", 404);
    }
    resolvedHackathonId = firstHackathon.id;
  }

  const [hackathon, problem, judge] = await Promise.all([
    prisma.hackathon.findUnique({ where: { id: resolvedHackathonId } }),
    prisma.problem.findUnique({ where: { id: problemId } }),
    prisma.user.findUnique({ where: { id: judgeUserId } }),
  ]);

  if (!hackathon) throw new AppError("Hackathon not found", 404);
  if (!problem) throw new AppError("Problem statement not found", 404);
  if (!judge || judge.role !== "JUDGE") {
    throw new AppError("Selected user must be a registered active JUDGE", 400);
  }

  // Ensure problem is linked to hackathon if not already
  await prisma.hackathonProblem.upsert({
    where: {
      hackathonId_problemId: {
        hackathonId: resolvedHackathonId,
        problemId,
      },
    },
    create: { hackathonId: resolvedHackathonId, problemId },
    update: {},
  });

  // Upsert ProblemJudgeAssignment — guarantees only one active judge per (hackathonId, problemId)
  const assignment = await prisma.problemJudgeAssignment.upsert({
    where: {
      hackathonId_problemId: {
        hackathonId: resolvedHackathonId,
        problemId,
      },
    },
    create: {
      hackathonId: resolvedHackathonId,
      problemId,
      judgeUserId,
      status: "ASSIGNED",
      assignedBy: req.user?.id || null,
    },
    update: {
      judgeUserId,
      assignedBy: req.user?.id || null,
      assignedAt: new Date(),
    },
    include: {
      judge: { select: { id: true, name: true, email: true, avatar: true } },
      problem: { select: { id: true, code: true, title: true } },
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: req.user?.id || null,
      action: "JUDGE_ASSIGNED_TO_PROBLEM",
      entity: "ProblemJudgeAssignment",
      entityId: assignment.id,
      metadata: {
        hackathonId: resolvedHackathonId,
        problemId,
        judgeUserId,
      },
    },
  });

  return sendSuccess(res, { assignment }, "Judge assigned to problem statement successfully");
}

/**
 * DELETE /api/v1/assignments/:problemId
 * Remove a judge assignment from a problem statement.
 */
export async function removeJudgeAssignment(req: Request, res: Response) {
  const problemId = Array.isArray(req.params.problemId) ? req.params.problemId[0] : req.params.problemId;
  const hackathonId = typeof req.query.hackathonId === "string" ? req.query.hackathonId : undefined;

  const where: any = { problemId };
  if (hackathonId) {
    where.hackathonId = hackathonId;
  }

  const deleted = await prisma.problemJudgeAssignment.deleteMany({ where });

  if (deleted.count === 0) {
    throw new AppError("Assignment not found", 404);
  }

  await prisma.activityLog.create({
    data: {
      userId: req.user?.id || null,
      action: "JUDGE_ASSIGNMENT_REMOVED",
      entity: "Problem",
      entityId: problemId,
      metadata: { hackathonId: hackathonId || "ALL" },
    },
  });

  return sendSuccess(res, { removedCount: deleted.count }, "Judge assignment removed successfully");
}
