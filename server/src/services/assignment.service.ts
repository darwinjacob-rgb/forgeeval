import prisma from "../config/database.ts";
import { AppError } from "../utils/response.ts";

/**
 * Verify that a judge is assigned to the given problemId.
 * Admins and Organizers bypass this check.
 * Throws HTTP 403 if a JUDGE is not assigned to the problem.
 */
export async function assertJudgeAssignedToProblem(
  userId: string,
  userRole: string,
  problemId: string
): Promise<void> {
  if (userRole === "ADMIN" || userRole === "ORGANIZER") {
    return;
  }

  if (userRole !== "JUDGE") {
    throw new AppError("Forbidden: insufficient role permissions", 403);
  }

  const assignment = await prisma.problemJudgeAssignment.findFirst({
    where: {
      problemId,
      judgeUserId: userId,
    },
  });

  if (!assignment) {
    throw new AppError(
      "Forbidden: You are not assigned to this problem statement",
      403
    );
  }
}

/**
 * Verify that a judge is assigned to the problem statement of the given submissionId.
 * Also verifies that the problem statement has an active assignment before evaluation.
 */
export async function assertJudgeAssignedToSubmission(
  userId: string,
  userRole: string,
  submissionId: string,
  requireAnyAssignmentForEval = false
) {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      problem: true,
      team: {
        include: {
          hackathon: true,
        },
      },
    },
  });

  if (!submission) {
    throw new AppError("Submission not found", 404);
  }

  if (userRole === "JUDGE") {
    const assignment = await prisma.problemJudgeAssignment.findFirst({
      where: {
        problemId: submission.problemId,
        judgeUserId: userId,
      },
    });

    if (!assignment) {
      throw new AppError(
        "Forbidden: You are not assigned to evaluate submissions for this problem statement",
        403
      );
    }
  } else if (userRole !== "ADMIN" && userRole !== "ORGANIZER") {
    throw new AppError("Forbidden: insufficient role permissions", 403);
  } else if (requireAnyAssignmentForEval) {
    // Even for admin/organizer, do not allow an unassigned problem statement to be evaluated
    const anyAssignment = await prisma.problemJudgeAssignment.findFirst({
      where: { problemId: submission.problemId },
    });
    if (!anyAssignment) {
      throw new AppError(
        "Cannot evaluate: This problem statement is currently unassigned. Assign a judge first.",
        400
      );
    }
  }

  return submission;
}
