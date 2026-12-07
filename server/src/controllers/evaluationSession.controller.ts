import { Request, Response } from "express";
import prisma from "../config/database.ts";
import { sendSuccess, AppError } from "../utils/response.ts";
import { assertJudgeAssignedToSubmission } from "../services/assignment.service.ts";
import { EvaluationSessionService } from "../services/evaluationSession.service.ts";

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  return Array.isArray(val) ? val[0] : val;
}

/**
 * POST /api/v1/evaluations/:id/session/start
 * Start a tracked AI Evaluation Session for a submission.
 * Enforces judge-to-problem assignment authorization (HTTP 403 if unauthorized).
 */
export async function startEvaluationSession(req: Request, res: Response) {
  const submissionId = getParam(req, "id");
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  // Enforce strict backend authorization + ensure problem is assigned
  const submission = await assertJudgeAssignedToSubmission(
    userId,
    userRole,
    submissionId,
    true
  );

  // Create persistent EvaluationSession in PostgreSQL
  const session = await prisma.evaluationSession.create({
    data: {
      submissionId: submission.id,
      problemId: submission.problemId,
      judgeUserId: userId,
      status: "INITIALIZING",
      currentStage: 1,
      progress: 5,
    },
    include: {
      submission: {
        select: {
          id: true,
          projectName: true,
          repositoryUrl: true,
          githubUrl: true,
          branch: true,
          ingestionStatus: true,
          team: { select: { id: true, name: true } },
          problem: { select: { id: true, code: true, title: true } },
        },
      },
    },
  });

  // Trigger async real analysis
  EvaluationSessionService.triggerSession(session.id);

  return sendSuccess(
    res,
    { session },
    "AI evaluation session started",
    201
  );
}

/**
 * GET /api/v1/evaluations/session/:sessionId
 * Poll an EvaluationSession's real status, progress, and full AI Evaluation Report.
 */
export async function getEvaluationSession(req: Request, res: Response) {
  const sessionId = getParam(req, "sessionId");
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  const session = await prisma.evaluationSession.findUnique({
    where: { id: sessionId },
    include: {
      requirementEvaluations: {
        orderBy: { createdAt: "asc" },
      },
      submission: {
        select: {
          id: true,
          projectName: true,
          projectDescription: true,
          repositoryUrl: true,
          githubUrl: true,
          branch: true,
          ingestionStatus: true,
          language: true,
          framework: true,
          team: { select: { id: true, name: true } },
          problem: {
            select: { id: true, code: true, title: true, description: true },
          },
        },
      },
    },
  });

  if (!session) {
    throw new AppError("Evaluation session not found", 404);
  }

  // Enforce judge assignment authorization on session read
  await assertJudgeAssignedToSubmission(userId, userRole, session.submissionId);

  return sendSuccess(res, { session });
}

/**
 * GET /api/v1/evaluations/:id/sessions/latest
 * Get the most recent EvaluationSession for a submission (supports page refresh / resume).
 */
export async function getLatestEvaluationSession(req: Request, res: Response) {
  const submissionId = getParam(req, "id");
  const userId = req.user?.id;
  const userRole = req.user?.role;

  if (!userId || !userRole) {
    throw new AppError("Authentication required", 401);
  }

  await assertJudgeAssignedToSubmission(userId, userRole, submissionId);

  const session = await prisma.evaluationSession.findFirst({
    where: { submissionId },
    orderBy: { startedAt: "desc" },
    include: {
      requirementEvaluations: {
        orderBy: { createdAt: "asc" },
      },
      submission: {
        select: {
          id: true,
          projectName: true,
          projectDescription: true,
          repositoryUrl: true,
          githubUrl: true,
          branch: true,
          ingestionStatus: true,
          language: true,
          framework: true,
          team: { select: { id: true, name: true } },
          problem: {
            select: { id: true, code: true, title: true, description: true },
          },
        },
      },
    },
  });

  return sendSuccess(res, { session });
}
