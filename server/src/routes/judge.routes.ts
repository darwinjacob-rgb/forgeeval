import { Router } from "express";
import {
  submitJudgeEvaluation,
  getEvaluationsBySubmission,
  getMyAssignedProblems,
  getProblemSubmissionsForJudge,
  getJudgeEvaluationForm,
  saveJudgeEvaluationForm,
  reopenJudgeEvaluation,
} from "../controllers/judge.controller.ts";
import { requireAuth, requireRole } from "../middleware/auth.ts";

const router = Router();

// Problem-Specific Judge Dashboard & Evaluation Routes
router.get("/my-problems", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), getMyAssignedProblems);
router.get("/problems/:problemId/submissions", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), getProblemSubmissionsForJudge);
router.get("/evaluations/:submissionId", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), getJudgeEvaluationForm);
router.post("/evaluations/:submissionId", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), saveJudgeEvaluationForm);
router.post("/evaluations/:evaluationId/reopen", requireAuth, requireRole(["ADMIN", "ORGANIZER"]), reopenJudgeEvaluation);

// Legacy endpoints preserved
router.post("/evaluate", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), submitJudgeEvaluation);
router.get("/submission/:submissionId", getEvaluationsBySubmission);

export default router;
