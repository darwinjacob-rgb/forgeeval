import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import prisma from "../config/database.ts";
import { RequirementEvalStatus } from "@prisma/client";
import { RequirementMappingService } from "./requirementMapping.service.ts";
import { SecurityService } from "./security.service.ts";
import { RuntimeService } from "./runtime.service.ts";

export class EvaluationSessionService {
  private static findRepoDir(submissionId: string): string | null {
    const baseDir = path.join(os.tmpdir(), "forgeeval-ingest");
    if (!fs.existsSync(baseDir)) return null;

    try {
      const entries = fs.readdirSync(baseDir);
      const matching = entries
        .filter((e) => e.startsWith(submissionId))
        .map((e) => ({
          full: path.join(baseDir, e),
          mtime: fs.statSync(path.join(baseDir, e)).mtimeMs,
        }))
        .sort((a, b) => b.mtime - a.mtime);

      return matching[0]?.full ?? null;
    } catch {
      return null;
    }
  }

  private static isValidGitHubUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        parsed.hostname.includes("github.com") &&
        parsed.pathname.split("/").filter(Boolean).length >= 2
      );
    } catch {
      return false;
    }
  }

  /**
   * Kick off asynchronous execution of an EvaluationSession.
   */
  public static triggerSession(sessionId: string): void {
    setImmediate(() => {
      EvaluationSessionService.executeSession(sessionId).catch((err) => {
        console.error(`[EvaluationSession] Fatal error in session ${sessionId}:`, err);
      });
    });
  }

  /**
   * Execute all 6 evaluation stages and persist genuine results in PostgreSQL.
   */
  public static async executeSession(sessionId: string): Promise<void> {
    const session = await prisma.evaluationSession.findUnique({
      where: { id: sessionId },
      include: {
        submission: {
          include: {
            team: true,
            problem: {
              include: { requirements: true },
            },
            files: true,
            frameworks: true,
            dependencies: true,
            requirementResults: { include: { requirement: true } },
            securityFindings: true,
            runtimeTests: true,
          },
        },
      },
    });

    if (!session) return;

    const { submission } = session;
    const problem = submission.problem;
    const repoUrl = submission.githubUrl || submission.repositoryUrl;

    try {
      // ── Stage 1: Repository Initialization (0-15%) ──────────────────────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "INITIALIZING",
          currentStage: 1,
          progress: 10,
        },
      });

      const validUrl = this.isValidGitHubUrl(repoUrl);
      const repoDir = this.findRepoDir(submission.id);
      const hasFilesInDb = submission.files.length > 0;
      const hasRealRepoAccess = Boolean(repoDir || (submission.ingestionStatus === "READY" && hasFilesInDb));

      if (!validUrl) {
        await prisma.evaluationSession.update({
          where: { id: sessionId },
          data: {
            status: "FAILED",
            errorMessage: `Invalid GitHub repository URL: "${repoUrl}". Please verify the submitted repository link.`,
          },
        });
        return;
      }

      // ── Stage 2: Source Code Inspection (15-35%) ────────────────────────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "INSPECTING",
          currentStage: 2,
          progress: 30,
          isSimulated: !hasRealRepoAccess,
        },
      });

      const languageCounts: Record<string, number> = {};
      for (const f of submission.files) {
        const lang = f.language || f.extension || "Other";
        languageCounts[lang] = (languageCounts[lang] || 0) + 1;
      }
      if (Object.keys(languageCounts).length === 0 && submission.language) {
        languageCounts[submission.language] = 1;
      }

      const detectedLanguages = Object.entries(languageCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([name, fileCount]) => ({ name, fileCount }));

      const detectedTechnologies = submission.frameworks.map((f) => f.name);
      if (submission.framework && !detectedTechnologies.includes(submission.framework)) {
        detectedTechnologies.push(submission.framework);
      }

      // ── Stage 3: Requirement Verification (35-60%) ──────────────────────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "VERIFYING",
          currentStage: 3,
          progress: 55,
        },
      });

      // Run real RequirementMappingService if repoDir exists and no results yet
      if (repoDir && submission.requirementResults.length === 0 && problem.requirements.length > 0) {
        try {
          await RequirementMappingService.mapRequirements(submission.id, problem.id, repoDir);
        } catch (mapErr) {
          console.warn(`[EvaluationSession] Requirement mapping warning:`, mapErr);
        }
      }

      // Reload requirement results after mapping
      const freshReqResults = await prisma.requirementResult.findMany({
        where: { submissionId: submission.id },
        include: { requirement: true },
      });

      const reqEvaluationsToCreate: Array<{
        sessionId: string;
        submissionId: string;
        requirementId: string | null;
        requirementName: string;
        status: RequirementEvalStatus;
        evidence: string | null;
        fileReferences: string[];
        explanation: string;
        confidence: number | null;
      }> = [];

      if (freshReqResults.length > 0) {
        for (const rr of freshReqResults) {
          let parsedEvidence: { evidence?: string[]; matchedFiles?: string[] } = {};
          try {
            if (rr.explanation) parsedEvidence = JSON.parse(rr.explanation);
          } catch {
            /* ignore non-JSON */
          }

          const files = [
            ...(rr.filePath ? [rr.filePath] : []),
            ...(parsedEvidence.matchedFiles || []),
          ].filter(Boolean);

          // Never mark fulfilled without evidence
          let mappedStatus: RequirementEvalStatus = "UNABLE_TO_VERIFY";
          if (rr.status === "SATISFIED" && (files.length > 0 || rr.evidence)) {
            mappedStatus = "FULFILLED";
          } else if (rr.status === "PARTIAL") {
            mappedStatus = "PARTIALLY_FULFILLED";
          } else if (rr.status === "MISSING") {
            mappedStatus = hasRealRepoAccess ? "NOT_FULFILLED" : "UNABLE_TO_VERIFY";
          }

          reqEvaluationsToCreate.push({
            sessionId,
            submissionId: submission.id,
            requirementId: rr.requirementId,
            requirementName: rr.requirement.title,
            status: mappedStatus,
            evidence: rr.evidence || (parsedEvidence.evidence || []).join("; ") || null,
            fileReferences: Array.from(new Set(files)).slice(0, 8),
            explanation:
              rr.evidence ||
              (mappedStatus === "UNABLE_TO_VERIFY"
                ? "Insufficient repository file evidence to verify this requirement."
                : `Mapped against repository artifacts with ${Math.round((rr.confidence ?? 0) * 100)}% match confidence.`),
            confidence: hasRealRepoAccess && typeof rr.confidence === "number"
              ? Math.round(rr.confidence * 100)
              : null,
          });
        }
      } else {
        // Fallback to Problem's structured requirement arrays or Requirement rows
        const problemReqRows = problem.requirements;
        if (problemReqRows.length > 0) {
          for (const reqRow of problemReqRows) {
            reqEvaluationsToCreate.push({
              sessionId,
              submissionId: submission.id,
              requirementId: reqRow.id,
              requirementName: reqRow.title,
              status: "UNABLE_TO_VERIFY",
              evidence: null,
              fileReferences: [],
              explanation: hasRealRepoAccess
                ? "Requirement mapping did not produce a deterministic file match; manual judge review recommended."
                : "Simulated/fallback mode: repository source files were not cloned on disk, so requirement cannot be verified.",
              confidence: null,
            });
          }
        } else {
          const fallbackTexts = [
            ...problem.functionalRequirements,
            ...problem.technicalRequirements,
            ...problem.securityRequirements,
          ].slice(0, 10);

          for (const text of fallbackTexts) {
            reqEvaluationsToCreate.push({
              sessionId,
              submissionId: submission.id,
              requirementId: null,
              requirementName: text,
              status: "UNABLE_TO_VERIFY",
              evidence: null,
              fileReferences: [],
              explanation: hasRealRepoAccess
                ? "No extracted requirement rules configured for this problem; manual verification required."
                : "Repository source code unavailable locally; requirement cannot be verified automatically.",
              confidence: null,
            });
          }
        }
      }

      if (reqEvaluationsToCreate.length > 0) {
        await prisma.requirementEvaluation.createMany({
          data: reqEvaluationsToCreate,
        });
      }

      // ── Stage 4: Code Quality, Security & Runtime Analysis (60-80%) ─────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "ANALYZING",
          currentStage: 4,
          progress: 75,
        },
      });

      if (repoDir && submission.securityFindings.length === 0) {
        try {
          await SecurityService.analyzeSubmission(submission.id, repoUrl);
        } catch (secErr) {
          console.warn(`[EvaluationSession] Security analysis warning:`, secErr);
        }
      }

      if (repoDir && submission.runtimeTests.length === 0) {
        try {
          await RuntimeService.runRuntimeTests(submission.id, repoDir, submission.demoUrl || undefined);
        } catch (rtErr) {
          console.warn(`[EvaluationSession] Runtime check warning:`, rtErr);
        }
      }

      const [freshSecurityFindings, freshRuntimeTests] = await Promise.all([
        prisma.securityFinding.findMany({
          where: { submissionId: submission.id },
          orderBy: { severity: "asc" },
        }),
        prisma.runtimeTest.findMany({
          where: { submissionId: submission.id },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      // ── Stage 5: Evaluation Synthesis (80-95%) ──────────────────────────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "SYNTHESIZING",
          currentStage: 5,
          progress: 90,
        },
      });

      const hasReadme = Boolean(
        submission.readmeContent ||
          submission.files.some((f) => f.filename.toLowerCase().includes("readme"))
      );

      const fulfilledCount = reqEvaluationsToCreate.filter((r) => r.status === "FULFILLED").length;
      const partialCount = reqEvaluationsToCreate.filter((r) => r.status === "PARTIALLY_FULFILLED").length;
      const notFulfilledCount = reqEvaluationsToCreate.filter((r) => r.status === "NOT_FULFILLED").length;
      const unableCount = reqEvaluationsToCreate.filter((r) => r.status === "UNABLE_TO_VERIFY").length;

      const structureObservations: string[] = [];
      if (submission.files.length > 0) {
        structureObservations.push(`Indexed ${submission.files.length} files across the submitted repository.`);
      } else {
        structureObservations.push(
          "No repository file tree indexed in database (repository ingestion has not completed or was skipped)."
        );
      }
      if (submission.dependencies.length > 0) {
        structureObservations.push(`Detected ${submission.dependencies.length} package dependencies.`);
      }
      if (detectedTechnologies.length > 0) {
        structureObservations.push(`Frameworks/libraries identified: ${detectedTechnologies.join(", ")}.`);
      }

      const codeQualityObservations: string[] = [];
      if (submission.linesOfCode !== null && submission.linesOfCode !== undefined) {
        codeQualityObservations.push(`Measured ${submission.linesOfCode.toLocaleString()} lines of code.`);
      }
      if (submission.cyclomaticComplexity !== null && submission.cyclomaticComplexity !== undefined) {
        codeQualityObservations.push(`Average cyclomatic complexity: ${submission.cyclomaticComplexity}.`);
      }
      if (submission.testCoverage !== null && submission.testCoverage !== undefined) {
        codeQualityObservations.push(`Reported test coverage: ${submission.testCoverage}%.`);
      }
      if (codeQualityObservations.length === 0) {
        codeQualityObservations.push(
          hasRealRepoAccess
            ? "Static AST metrics were not pre-computed; review source files directly in the repository."
            : "Code quality metrics unavailable without cloned repository access."
        );
      }

      const documentationObservations: string[] = [];
      if (hasReadme) {
        documentationObservations.push(
          `README documentation detected${submission.readmeContent ? ` (${submission.readmeContent.length} characters)` : ""}.`
        );
      } else {
        documentationObservations.push("No README.md file was detected in the indexed repository.");
      }
      if (submission.docUrl) {
        documentationObservations.push(`External documentation URL provided: ${submission.docUrl}`);
      }

      const reportData = {
        repositoryStatus: {
          url: repoUrl,
          branch: submission.branch,
          ingestionStatus: submission.ingestionStatus,
          hasRealRepoAccess,
          isSimulated: !hasRealRepoAccess,
          fileCount: submission.files.length,
        },
        structureObservations,
        detectedLanguages,
        detectedTechnologies,
        requirementSummary: {
          total: reqEvaluationsToCreate.length,
          fulfilled: fulfilledCount,
          partiallyFulfilled: partialCount,
          notFulfilled: notFulfilledCount,
          unableToVerify: unableCount,
        },
        codeQualityObservations,
        documentationObservations,
        securityCheckPerformed: freshSecurityFindings.length > 0 || hasRealRepoAccess,
        securityFindings: freshSecurityFindings.map((f) => ({
          id: f.id,
          severity: f.severity,
          title: f.title,
          description: f.description,
          filePath: f.filePath,
          lineNumber: f.lineNumber,
          recommendation: f.recommendation,
        })),
        runtimeTestPerformed: freshRuntimeTests.length > 0,
        runtimeTests: freshRuntimeTests.map((t) => ({
          id: t.id,
          name: t.name,
          status: t.status,
          duration: t.duration,
          category: t.category,
          errorMessage: t.errorMessage,
        })),
      };

      // Update assignment status to IN_PROGRESS if currently ASSIGNED
      await prisma.problemJudgeAssignment.updateMany({
        where: {
          problemId: problem.id,
          status: "ASSIGNED",
        },
        data: { status: "IN_PROGRESS" },
      });

      // ── Stage 6: Evaluation Complete (100%) ─────────────────────────────
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "COMPLETED",
          currentStage: 6,
          progress: 100,
          reportData: reportData as any,
          completedAt: new Date(),
        },
      });
    } catch (err: any) {
      console.error(`[EvaluationSession] Error during session ${sessionId}:`, err);
      await prisma.evaluationSession.update({
        where: { id: sessionId },
        data: {
          status: "FAILED",
          errorMessage: err?.message || "Unexpected error during repository analysis.",
        },
      });
    }
  }
}
