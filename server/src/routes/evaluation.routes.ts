import { Router } from "express";
import {
  triggerEvaluation,
  getPipelineStatus,
  getRequirementMapping,
  getSecurityFindings,
  updateFindingStatus,
  getRuntimeResults,
  getFinalResult,
  getScoringConfig,
  updateScoringConfig,
  saveJudgeOverride,
  reevaluateSubmission,
  getAIEvaluationDetails,
  getSecurityReport,
  getRuntimeReport,
} from "../controllers/evaluation.controller.ts";
import { requireAuth, requireRole } from "../middleware/auth.ts";
import {
  startEvaluationSession,
  getEvaluationSession,
  getLatestEvaluationSession,
} from "../controllers/evaluationSession.controller.ts";

const router = Router();

// Phase 3 Scoring Weight Configuration
router.get("/scoring-config", getScoringConfig);
router.post("/scoring-config", requireAuth, updateScoringConfig);

// Tracked 15-Second Cinematic AI Evaluation Sessions (Role & Assignment Protected)
router.post("/:id/session/start", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), startEvaluationSession);
router.get("/session/:sessionId", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), getEvaluationSession);
router.get("/:id/sessions/latest", requireAuth, requireRole(["JUDGE", "ADMIN", "ORGANIZER"]), getLatestEvaluationSession);

// Phase 2 Pipeline Endpoints
router.post("/:id/evaluate", triggerEvaluation);
router.get("/:id/pipeline-status", getPipelineStatus);
router.get("/:id/requirement-mapping", getRequirementMapping);
router.get("/:id/security-findings", getSecurityFindings);
router.patch("/:id/security-findings/:findingId", requireAuth, updateFindingStatus);
router.get("/:id/runtime-results", getRuntimeResults);

// Phase 3 Evaluation Results & Judge Override Endpoints
router.get("/:id/final-result", getFinalResult);
router.post("/:id/judge-override", requireAuth, saveJudgeOverride);

// Legacy & Re-evaluation endpoints
router.post("/:id/re-evaluate", requireAuth, reevaluateSubmission);
router.get("/:id/ai-details", getAIEvaluationDetails);
router.get("/:id/security-report", getSecurityReport);
router.get("/:id/runtime-report", getRuntimeReport);

export default router;
