import { Router } from "express";
import {
  getAssignmentOverview,
  assignJudgeToProblem,
  removeJudgeAssignment,
} from "../controllers/assignment.controller.ts";
import { requireAuth, requireRole } from "../middleware/auth.ts";

const router = Router();

router.use(requireAuth, requireRole(["ADMIN", "ORGANIZER"]));

router.get("/overview", getAssignmentOverview);
router.post("/", assignJudgeToProblem);
router.delete("/:problemId", removeJudgeAssignment);

export default router;
