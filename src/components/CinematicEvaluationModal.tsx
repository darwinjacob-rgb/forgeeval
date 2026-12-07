import React, { useState, useEffect, useRef } from "react"
import {
  Terminal,
  FolderGit2,
  FileCode2,
  CheckCircle2,
  ShieldCheck,
  Cpu,
  AlertCircle,
  Loader2,
  X,
  RotateCw,
  ArrowRight,
  Layers,
  GitBranch,
} from "lucide-react"
import { Button, Badge } from "./CommonUI"
import { evaluationSessionApi } from "../services/api"

interface CinematicEvaluationModalProps {
  sessionId: string
  initialSession?: any
  onComplete: (completedSession: any) => void
  onRetry?: () => void
  onClose: () => void
}

interface TimelineStage {
  stage: number
  title: string
  startSec: number
  endSec: number
  bullets: string[]
}

const TIMELINE_STAGES: TimelineStage[] = [
  {
    stage: 1,
    title: "Repository Initialization",
    startSec: 0,
    endSec: 2,
    bullets: [
      "Establishing analysis session.",
      "Validating GitHub repository URL.",
      "Initializing evaluation engine.",
    ],
  },
  {
    stage: 2,
    title: "Source Code Inspection",
    startSec: 2,
    endSec: 5,
    bullets: [
      "Inspecting repository structure.",
      "Identifying programming languages.",
      "Analysing source code files.",
      "Reviewing project architecture.",
    ],
  },
  {
    stage: 3,
    title: "Requirement Verification",
    startSec: 5,
    endSec: 8,
    bullets: [
      "Loading assigned problem statement.",
      "Extracting mandatory requirements.",
      "Comparing implementation evidence.",
      "Identifying fulfilled and missing requirements.",
    ],
  },
  {
    stage: 4,
    title: "Code Quality Analysis",
    startSec: 8,
    endSec: 11,
    bullets: [
      "Reviewing code organisation.",
      "Checking maintainability indicators.",
      "Analysing potential issues.",
      "Inspecting documentation and project structure.",
    ],
  },
  {
    stage: 5,
    title: "Evaluation Synthesis",
    startSec: 11,
    endSec: 13,
    bullets: [
      "Consolidating analysis findings.",
      "Preparing requirement assessment.",
      "Generating evidence-based observations.",
      "Preparing judge review summary.",
    ],
  },
  {
    stage: 6,
    title: "Evaluation Complete",
    startSec: 13,
    endSec: 15,
    bullets: [
      "AI evaluation process completed.",
      "Findings prepared successfully.",
      "Judge review interface ready.",
    ],
  },
]

export const CinematicEvaluationModal: React.FC<CinematicEvaluationModalProps> =
  ({ sessionId, initialSession, onComplete, onRetry, onClose }) => {
    const [session, setSession] = useState<any>(initialSession || null)
    const [elapsedMs, setElapsedMs] = useState<number>(0)
    const [pollError, setPollError] = useState<string | null>(null)
    const startTimeRef = useRef<number>(Date.now())
    const autoNavigatedRef = useRef<boolean>(false)

    // Elapsed timer (ticks every 100ms for smooth progress)
    useEffect(() => {
      startTimeRef.current = Date.now()
      const timer = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current)
      }, 100)
      return () => clearInterval(timer)
    }, [sessionId])

    // Poll real backend EvaluationSession state
    useEffect(() => {
      let active = true

      const poll = async () => {
        try {
          const res = await evaluationSessionApi.getSession(sessionId)
          if (!active) return
          setSession(res.session)
          setPollError(null)
        } catch (err: any) {
          if (!active) return
          setPollError(err.message || "Failed to reach evaluation session")
        }
      }

      poll()
      const interval = setInterval(poll, 1200)
      return () => {
        active = false
        clearInterval(interval)
      }
    }, [sessionId])

    const elapsedSec = elapsedMs / 1000
    const backendStatus = session?.status || "INITIALIZING"
    const isBackendCompleted = backendStatus === "COMPLETED"
    const isBackendFailed = backendStatus === "FAILED"

    // Determine visual stage truthfully:
    // Advance along the 15-second timeline, but NEVER enter Stage 6 until backend is COMPLETED.
    let visualStage = 1
    if (elapsedSec >= 13 && isBackendCompleted) {
      visualStage = 6
    } else if (elapsedSec >= 11) {
      visualStage = 5
    } else if (elapsedSec >= 8) {
      visualStage = 4
    } else if (elapsedSec >= 5) {
      visualStage = 3
    } else if (elapsedSec >= 2) {
      visualStage = 2
    } else {
      visualStage = 1
    }

    // Calculate truthful progress percentage
    let progressPct = Math.min(95, Math.round((elapsedSec / 14) * 95))
    if (visualStage === 5 && !isBackendCompleted) {
      progressPct = 92 // Hold truthfully while backend finishes
    }
    if (visualStage === 6 && isBackendCompleted) {
      progressPct = 100
    }

    // Auto-transition to results ~1.2s after reaching Stage 6 (100% + backend COMPLETED)
    useEffect(() => {
      if (
        visualStage === 6 &&
        isBackendCompleted &&
        !autoNavigatedRef.current
      ) {
        const timeout = setTimeout(() => {
          if (!autoNavigatedRef.current) {
            autoNavigatedRef.current = true
            onComplete(session)
          }
        }, 1200)
        return () => clearTimeout(timeout)
      }
    }, [visualStage, isBackendCompleted, session, onComplete])

    const activeStageMeta = TIMELINE_STAGES[visualStage - 1]
    const formatElapsed = (sec: number) => {
      const whole = Math.floor(sec)
      const mins = String(Math.floor(whole / 60)).padStart(2, "0")
      const secs = String(whole % 60).padStart(2, "0")
      return `${mins}:${secs}`
    }

    const submission = session?.submission || {}
    const teamName = submission?.team?.name || "Submitted Team"
    const projectTitle = submission?.projectName || `${teamName} Project`
    const problemCode = submission?.problem?.code || "PS-TRACK"
    const repoUrl =
      submission?.githubUrl || submission?.repositoryUrl || "Validating URL..."

    return (
      <div
        className="fixed inset-0 z-[100] bg-[#08090B] text-[#F5F5F2] flex flex-col overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="ForgeEval AI Evaluation Engine"
      >
        {/* Subtle Animated Grid Background */}
        <div className="fixed inset-0 bg-grid-pattern opacity-40 pointer-events-none" />
        <div className="fixed top-0 left-0 right-0 h-1 bg-[#181B1F] z-20">
          <div
            className="h-full bg-[#FF6A1A] transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Top Command Header */}
        <header className="relative z-10 border-b border-[#292D32] bg-[#0c0d10]/90 backdrop-blur-md px-4 sm:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FF6A1A] flex items-center justify-center font-black text-[#08090B] font-mono text-sm">
              FV
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold tracking-wider text-sm text-[#F5F5F2]">
                  FORGEEVAL AI ENGINE
                </span>
                {session?.isSimulated && (
                  <Badge variant="warning">SIMULATED DEMONSTRATION</Badge>
                )}
              </div>
              <p className="text-[11px] font-mono text-[#FF8A3D] uppercase tracking-widest">
                {isBackendFailed
                  ? "ANALYSIS INTERRUPTED"
                  : visualStage === 6 && isBackendCompleted
                    ? "EVALUATION COMPLETE"
                    : "REPOSITORY ANALYSIS IN PROGRESS"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#111316] border border-[#292D32] text-[#92979D]">
              <span>ELAPSED</span>
              <span className="text-[#F5F5F2] font-bold">
                {formatElapsed(elapsedSec)}
              </span>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-[#111316] border border-[#292D32] text-[#92979D] hover:text-[#F5F5F2] hover:border-[#FF6A1A]/50 transition-colors"
              title="Close Evaluation Window"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Command Center Body */}
        <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 flex flex-col justify-center gap-6">
          {/* Session Telemetry Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs">
            <div className="bg-[#111316] border border-[#292D32] rounded-xl p-3.5">
              <span className="text-[10px] text-[#92979D] uppercase block">
                Team & Submission
              </span>
              <span className="text-sm font-bold text-[#F5F5F2] truncate block mt-0.5">
                {teamName}
              </span>
              <span className="text-[11px] text-[#92979D] truncate block">
                {projectTitle}
              </span>
            </div>

            <div className="bg-[#111316] border border-[#292D32] rounded-xl p-3.5">
              <span className="text-[10px] text-[#92979D] uppercase block">
                Problem Statement
              </span>
              <span className="text-sm font-bold text-[#FF8A3D] block mt-0.5">
                {problemCode}
              </span>
              <span className="text-[11px] text-[#92979D] truncate block">
                {submission?.problem?.title || "Assigned Track"}
              </span>
            </div>

            <div className="bg-[#111316] border border-[#292D32] rounded-xl p-3.5">
              <span className="text-[10px] text-[#92979D] uppercase block">
                Repository Target
              </span>
              <span className="text-xs font-semibold text-[#F5F5F2] truncate block mt-1 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#FF6A1A] shrink-0" />
                <span className="truncate">
                  {repoUrl.replace("https://github.com/", "")}
                </span>
              </span>
            </div>

            <div className="bg-[#111316] border border-[#292D32] rounded-xl p-3.5">
              <span className="text-[10px] text-[#92979D] uppercase block">
                Session ID & Progress
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-[#92979D] truncate max-w-[120px]">
                  {sessionId}
                </span>
                <span className="text-base font-black text-[#FF6A1A]">
                  {progressPct}%
                </span>
              </div>
            </div>
          </div>

          {/* Error State if Backend Failed */}
          {(isBackendFailed || pollError) && (
            <div className="bg-[#111316] border border-[#FF5C5C]/40 rounded-2xl p-6 font-mono space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-[#FF5C5C] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-[#FF5C5C] uppercase">
                    Evaluation Session Failed
                  </h2>
                  <p className="text-xs text-[#F5F5F2] mt-1">
                    {session?.errorMessage ||
                      pollError ||
                      "Unable to complete repository analysis."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {onRetry && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<RotateCw className="w-3.5 h-3.5" />}
                    onClick={onRetry}
                  >
                    Retry Evaluation
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={onClose}>
                  Return to Submissions
                </Button>
              </div>
            </div>
          )}

          {/* Active 6-Stage Analysis Grid */}
          {!isBackendFailed && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: 6-Stage Sequential Timeline */}
              <div className="lg:col-span-5 bg-[#111316] border border-[#292D32] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-[#292D32] font-mono text-xs">
                  <span className="uppercase font-bold text-[#F5F5F2]">
                    Analysis Pipeline Stages
                  </span>
                  <span className="text-[#FF8A3D]">
                    Stage {visualStage} / 6
                  </span>
                </div>

                <div className="space-y-2.5">
                  {TIMELINE_STAGES.map((st) => {
                    const isDone =
                      visualStage > st.stage ||
                      (st.stage === 6 && isBackendCompleted)
                    const isCurrent = visualStage === st.stage && !isDone
                    return (
                      <div
                        key={st.stage}
                        className={`p-3 rounded-xl border font-mono text-xs transition-all duration-300 flex items-center justify-between ${
                          isCurrent
                            ? "bg-[#181B1F] border-[#FF6A1A] text-[#F5F5F2]"
                            : isDone
                              ? "bg-[#111316] border-[#45D483]/30 text-[#F5F5F2]"
                              : "bg-[#08090B]/60 border-[#1E2227] text-[#92979D] opacity-60"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-[#45D483] shrink-0" />
                          ) : isCurrent ? (
                            <Loader2 className="w-4 h-4 text-[#FF6A1A] animate-spin shrink-0" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-[#292D32] flex items-center justify-center text-[10px]">
                              {st.stage}
                            </span>
                          )}
                          <div>
                            <div className="font-bold">{st.title}</div>
                            <div className="text-[10px] text-[#92979D]">
                              {st.startSec}–{st.endSec}s window
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] uppercase">
                          {isDone ? "DONE" : isCurrent ? "ACTIVE" : "QUEUED"}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Right: Live Stage Command Console & Visual Indicator */}
              <div className="lg:col-span-7 bg-[#111316] border border-[#292D32] rounded-2xl p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-[#292D32]">
                    <div className="flex items-center gap-2.5">
                      <Terminal className="w-5 h-5 text-[#FF6A1A]" />
                      <div>
                        <div className="text-xs font-mono text-[#92979D] uppercase">
                          Analyzing submitted project...
                        </div>
                        <h2 className="text-lg font-bold font-mono text-[#F5F5F2] uppercase">
                          Stage {activeStageMeta.stage}: {activeStageMeta.title}
                        </h2>
                      </div>
                    </div>
                    <Badge
                      variant={
                        visualStage === 6 && isBackendCompleted
                          ? "success"
                          : "orange"
                      }
                      pulse={visualStage < 6}
                    >
                      {visualStage === 6 && isBackendCompleted
                        ? "READY"
                        : "PROCESSING"}
                    </Badge>
                  </div>

                  {/* Stage-Specific Bullet Feed */}
                  <div className="mt-5 space-y-3 font-mono text-xs">
                    {activeStageMeta.bullets.map((bullet, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-[#08090B] border border-[#292D32] flex items-center gap-3"
                      >
                        {visualStage === 6 && isBackendCompleted ? (
                          <CheckCircle2 className="w-4 h-4 text-[#45D483] shrink-0" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-[#FF6A1A] animate-pulse shrink-0" />
                        )}
                        <span className="text-[#F5F5F2]">{bullet}</span>
                      </div>
                    ))}

                    {visualStage === 5 &&
                      elapsedSec >= 13 &&
                      !isBackendCompleted && (
                        <div className="p-3 rounded-xl bg-[#FFB547]/10 border border-[#FFB547]/30 text-[#FFB547] flex items-center gap-2.5">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>
                            Backend analysis is still running ({backendStatus}).
                            Waiting for real analysis completion...
                          </span>
                        </div>
                      )}

                    {session?.isSimulated && (
                      <div className="p-3 rounded-xl bg-[#181B1F] border border-[#292D32] text-[#92979D] text-[11px]">
                        <strong className="text-[#FFB547]">Notice:</strong>{" "}
                        Cloned repository source files are not present on disk
                        for this submission. This session is running in labelled
                        demonstration mode and will mark unverified requirements
                        as <em>Unable to Verify</em>.
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Stage Visual Indicators */}
                <div className="pt-4 border-t border-[#292D32] flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
                  <div className="flex items-center gap-4 text-[#92979D]">
                    <span className="flex items-center gap-1.5">
                      <FolderGit2 className="w-4 h-4 text-[#FF6A1A]" />
                      GitHub Target
                    </span>
                    <span className="flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4 text-[#FF8A3D]" />
                      AST & Structure
                    </span>
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#45D483]" />
                      Evidence Trace
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 text-[#38BDF8]" />
                      Synthesis
                    </span>
                  </div>

                  {visualStage === 6 && isBackendCompleted && (
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<ArrowRight className="w-4 h-4" />}
                      onClick={() => {
                        autoNavigatedRef.current = true
                        onComplete(session)
                      }}
                    >
                      OPEN AI EVALUATION REPORT
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    )
  }

export default CinematicEvaluationModal
