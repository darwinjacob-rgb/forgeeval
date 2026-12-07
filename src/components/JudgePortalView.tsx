import React, { useState, useEffect, useCallback } from "react"
import {
  FileText,
  FolderGit2,
  CheckCircle2,
  Clock,
  Play,
  ArrowLeft,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  BarChart3,
  Award,
} from "lucide-react"
import { Card, Badge, Button, ProgressBar } from "./CommonUI"
import { judgeApi, evaluationSessionApi } from "../services/api"
import { CinematicEvaluationModal } from "./CinematicEvaluationModal"
import { AIEvaluationReportView } from "./AIEvaluationReportView"

const ACTIVE_SESSION_STORAGE_KEY = "forgeeval_active_eval_session"

interface JudgePortalViewProps {
  currentUser?: any
  onNavigate?: (view: string) => void
}

export const JudgePortalView: React.FC<JudgePortalViewProps> = ({
  currentUser,
}) => {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [metrics, setMetrics] = useState({
    assignedProblemsCount: 0,
    totalAssignedSubmissions: 0,
    pendingEvaluations: 0,
    completedEvaluations: 0,
  })
  const [assignedProblems, setAssignedProblems] = useState<any[]>([])

  // Drill-down states
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(
    null,
  )
  const [problemSubmissions, setProblemSubmissions] = useState<any[]>([])
  const [selectedProblemMeta, setSelectedProblemMeta] = useState<any>(null)
  const [loadingSubs, setLoadingSubs] = useState(false)

  // Active 15-second cinematic evaluation modal
  const [activeEvalSession, setActiveEvalSession] = useState<any>(null)
  const [startingSubId, setStartingSubId] = useState<string | null>(null)

  // Dedicated AI Evaluation Report & Scoring View
  const [reportSubmissionId, setReportSubmissionId] = useState<string | null>(
    null,
  )

  const loadMyProblems = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await judgeApi.getMyProblems()
      setMetrics(
        data.metrics || {
          assignedProblemsCount: 0,
          totalAssignedSubmissions: 0,
          pendingEvaluations: 0,
          completedEvaluations: 0,
        },
      )
      setAssignedProblems(data.assignedProblems || [])
    } catch (err: any) {
      setError(err.message || "Failed to load assigned problem statements")
    } finally {
      setLoading(false)
    }
  }, [])

  const loadProblemSubmissions = useCallback(async (problemId: string) => {
    setLoadingSubs(true)
    setError(null)
    try {
      const data = await judgeApi.getProblemSubmissions(problemId)
      setSelectedProblemMeta(data.problem)
      setProblemSubmissions(data.submissions || [])
    } catch (err: any) {
      setError(err.message || "Access denied or failed to load submissions")
      setSelectedProblemId(null)
    } finally {
      setLoadingSubs(false)
    }
  }, [])

  useEffect(() => {
    loadMyProblems()
  }, [loadMyProblems])

  // Resume active evaluation session if page was refreshed mid-evaluation
  useEffect(() => {
    try {
      const savedSessionId = sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY)
      if (savedSessionId) {
        evaluationSessionApi
          .getSession(savedSessionId)
          .then((res) => {
            if (
              res.session &&
              res.session.status !== "COMPLETED" &&
              res.session.status !== "FAILED"
            ) {
              setActiveEvalSession(res.session)
            } else {
              sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY)
            }
          })
          .catch(() => {
            sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY)
          })
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const handleOpenProblem = (problemId: string) => {
    setSelectedProblemId(problemId)
    setReportSubmissionId(null)
    loadProblemSubmissions(problemId)
  }

  const handleStartEvaluation = async (submissionId: string) => {
    setStartingSubId(submissionId)
    setError(null)
    try {
      const res = await evaluationSessionApi.startSession(submissionId)
      const sess = res.session
      try {
        sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, sess.id)
      } catch {
        // ignore
      }
      setActiveEvalSession(sess)
    } catch (err: any) {
      setError(err.message || "Unable to start AI evaluation session")
    } finally {
      setStartingSubId(null)
    }
  }

  const handleEvaluationComplete = (completedSession: any) => {
    try {
      sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY)
    } catch {
      // ignore
    }
    setActiveEvalSession(null)
    if (completedSession?.submissionId) {
      setReportSubmissionId(completedSession.submissionId)
    }
    if (selectedProblemId) {
      loadProblemSubmissions(selectedProblemId)
    }
    loadMyProblems()
  }

  const handleCloseEvalModal = () => {
    try {
      sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY)
    } catch {
      // ignore
    }
    setActiveEvalSession(null)
  }

  // Render Report & Scoring View if selected
  if (reportSubmissionId) {
    return (
      <>
        {activeEvalSession && (
          <CinematicEvaluationModal
            sessionId={activeEvalSession.id}
            initialSession={activeEvalSession}
            onComplete={handleEvaluationComplete}
            onRetry={() =>
              handleStartEvaluation(activeEvalSession.submissionId)
            }
            onClose={handleCloseEvalModal}
          />
        )}
        <AIEvaluationReportView
          submissionId={reportSubmissionId}
          userRole={currentUser?.role || "JUDGE"}
          onBack={() => {
            setReportSubmissionId(null)
            if (selectedProblemId) loadProblemSubmissions(selectedProblemId)
            loadMyProblems()
          }}
          onRerunEvaluation={(subId) => handleStartEvaluation(subId)}
        />
      </>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 15-Second Cinematic AI Evaluation Experience Overlay */}
      {activeEvalSession && (
        <CinematicEvaluationModal
          sessionId={activeEvalSession.id}
          initialSession={activeEvalSession}
          onComplete={handleEvaluationComplete}
          onRetry={() => handleStartEvaluation(activeEvalSession.submissionId)}
          onClose={handleCloseEvalModal}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#292D32]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[#FF6A1A] animate-pulse" />
            <span className="text-xs font-mono uppercase tracking-widest text-[#FF8A3D]">
              JUDGE EVALUATION PORTAL
            </span>
          </div>
          <h1 className="text-2xl font-bold font-mono text-[#F5F5F2] uppercase">
            Assigned Tracks & AI Evaluation Desk
          </h1>
          <p className="text-xs font-mono text-[#92979D]">
            Signed in as{" "}
            <span className="text-[#F5F5F2] font-bold">
              {currentUser?.name || "Judge"}
            </span>{" "}
            &bull; Showing only problem statements assigned to you.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            />
          }
          onClick={() => {
            loadMyProblems()
            if (selectedProblemId) loadProblemSubmissions(selectedProblemId)
          }}
        >
          REFRESH
        </Button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF5C5C]/10 border border-[#FF5C5C]/30 text-[#FF5C5C] font-mono text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Judge Dashboard Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[#92979D] uppercase">
              Assigned Problem Statements
            </span>
            <FileText className="w-4 h-4 text-[#FF6A1A]" />
          </div>
          <div className="mt-2 text-2xl font-black font-mono text-[#F5F5F2]">
            {metrics.assignedProblemsCount}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[#92979D] uppercase">
              Total Assigned Submissions
            </span>
            <FolderGit2 className="w-4 h-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 text-2xl font-black font-mono text-[#F5F5F2]">
            {metrics.totalAssignedSubmissions}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[#92979D] uppercase">
              Pending Evaluations
            </span>
            <Clock className="w-4 h-4 text-[#FFB547]" />
          </div>
          <div className="mt-2 text-2xl font-black font-mono text-[#FFB547]">
            {metrics.pendingEvaluations}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[#92979D] uppercase">
              Completed Evaluations
            </span>
            <CheckCircle2 className="w-4 h-4 text-[#45D483]" />
          </div>
          <div className="mt-2 text-2xl font-black font-mono text-[#45D483]">
            {metrics.completedEvaluations}
          </div>
        </Card>
      </div>

      {/* Either Submissions List for Selected Problem OR My Assigned Problem Statements */}
      {selectedProblemId ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="sm"
              icon={<ArrowLeft className="w-4 h-4" />}
              onClick={() => setSelectedProblemId(null)}
            >
              Back to My Assigned Problem Statements
            </Button>
            {selectedProblemMeta && (
              <Badge variant="orange">
                {selectedProblemMeta.code} &mdash; {selectedProblemMeta.title}
              </Badge>
            )}
          </div>

          <Card
            title={`Submissions for ${selectedProblemMeta?.code || "Problem Statement"}`}
            badge={
              <Badge variant="neutral">
                {problemSubmissions.length} SUBMISSIONS
              </Badge>
            }
          >
            {loadingSubs ? (
              <div className="p-8 text-center font-mono text-xs text-[#92979D]">
                Loading submissions for this track...
              </div>
            ) : problemSubmissions.length === 0 ? (
              <div className="p-8 text-center font-mono text-xs text-[#92979D]">
                No teams have submitted projects for this problem statement yet.
              </div>
            ) : (
              <div className="space-y-3">
                {problemSubmissions.map((sub) => {
                  const hasReport = sub.latestSession?.status === "COMPLETED"
                  const evalStatus = sub.judgeEvaluation?.status

                  return (
                    <div
                      key={sub.id}
                      className="p-4 rounded-xl bg-[#08090B] border border-[#292D32] flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-bold text-[#F5F5F2]">
                            {sub.team?.name}
                          </span>
                          <span className="text-[#92979D]">&bull;</span>
                          <span className="text-[#FF8A3D]">
                            {sub.projectName}
                          </span>
                          {evalStatus === "SUBMITTED" ? (
                            <Badge variant="success">
                              SCORED:{" "}
                              {sub.judgeEvaluation.weightedTotal.toFixed(1)}
                            </Badge>
                          ) : evalStatus === "DRAFT" ? (
                            <Badge variant="warning">DRAFT SAVED</Badge>
                          ) : (
                            <Badge variant="neutral">PENDING REVIEW</Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#92979D]">
                          <a
                            href={sub.repositoryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-[#FF8A3D] hover:underline"
                          >
                            <FolderGit2 className="w-3.5 h-3.5" />
                            <span>
                              {sub.repositoryUrl.replace(
                                "https://github.com/",
                                "",
                              )}
                            </span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <span>Branch: {sub.branch}</span>
                          {sub.language && <span>Lang: {sub.language}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {hasReport && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<BarChart3 className="w-3.5 h-3.5" />}
                            onClick={() => setReportSubmissionId(sub.id)}
                          >
                            {evalStatus === "SUBMITTED"
                              ? "VIEW EVALUATION"
                              : "REVIEW REPORT & SCORE"}
                          </Button>
                        )}
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<Play className="w-3.5 h-3.5" />}
                          loading={startingSubId === sub.id}
                          onClick={() => handleStartEvaluation(sub.id)}
                        >
                          START AI EVALUATION
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold font-mono uppercase tracking-wider text-[#F5F5F2]">
              My Assigned Problem Statements
            </h2>
            <span className="text-xs font-mono text-[#92979D]">
              {assignedProblems.length} Assigned Track
              {assignedProblems.length === 1 ? "" : "s"}
            </span>
          </div>

          {loading ? (
            <Card>
              <div className="p-8 text-center font-mono text-xs text-[#92979D]">
                Loading your assigned problem statements...
              </div>
            </Card>
          ) : assignedProblems.length === 0 ? (
            <Card>
              <div className="p-10 text-center font-mono text-xs text-[#92979D] space-y-2">
                <Award className="w-8 h-8 mx-auto text-[#92979D]/50" />
                <p className="text-sm font-bold text-[#F5F5F2]">
                  No Problem Statements Assigned Yet
                </p>
                <p>
                  The hackathon organizer has not assigned any problem
                  statements to your judge account.
                </p>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {assignedProblems.map((item) => (
                <div
                  key={item.assignmentId}
                  className="bg-[#111316] border border-[#292D32] hover:border-[#FF6A1A]/50 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors font-mono"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs px-2 py-0.5 rounded bg-[#FF6A1A]/15 text-[#FF8A3D] border border-[#FF6A1A]/30 font-bold">
                        {item.problem.code}
                      </span>
                      <Badge
                        variant={
                          item.metrics.progressPct === 100 &&
                          item.metrics.totalSubmissions > 0
                            ? "success"
                            : item.metrics.completedSubmissions > 0
                              ? "orange"
                              : "info"
                        }
                      >
                        {item.hackathonName}
                      </Badge>
                    </div>

                    <h3 className="text-base font-bold text-[#F5F5F2]">
                      {item.problem.title}
                    </h3>
                    <p className="text-xs text-[#92979D] line-clamp-2 leading-relaxed">
                      {item.problem.description}
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-[#292D32]">
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded-lg bg-[#08090B] border border-[#1E2227]">
                        <span className="text-[10px] text-[#92979D] block">
                          TOTAL
                        </span>
                        <span className="font-bold text-[#F5F5F2]">
                          {item.metrics.totalSubmissions}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-[#08090B] border border-[#1E2227]">
                        <span className="text-[10px] text-[#92979D] block">
                          PENDING
                        </span>
                        <span className="font-bold text-[#FFB547]">
                          {item.metrics.pendingSubmissions}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-[#08090B] border border-[#1E2227]">
                        <span className="text-[10px] text-[#92979D] block">
                          COMPLETED
                        </span>
                        <span className="font-bold text-[#45D483]">
                          {item.metrics.completedSubmissions}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-[#92979D]">
                          Evaluation Progress
                        </span>
                        <span className="text-[#F5F5F2] font-bold">
                          {item.metrics.progressPct}%
                        </span>
                      </div>
                      <ProgressBar value={item.metrics.progressPct} />
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      onClick={() => handleOpenProblem(item.problem.id)}
                    >
                      OPEN ASSIGNED SUBMISSIONS
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default JudgePortalView
