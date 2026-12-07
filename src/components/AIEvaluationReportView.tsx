import React, { useState, useEffect, useCallback } from "react"
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  FolderGit2,
  ExternalLink,
  Shield,
  Terminal,
  FileText,
  Code2,
  Award,
  Save,
  Lock,
  Unlock,
  Info,
  RotateCw,
} from "lucide-react"
import { Card, Badge, Button, ProgressBar } from "./CommonUI"
import { judgeApi } from "../services/api"

interface AIEvaluationReportViewProps {
  submissionId: string
  userRole?: string
  onBack: () => void
  onRerunEvaluation?: (submissionId: string) => void
}

export const AIEvaluationReportView: React.FC<AIEvaluationReportViewProps> = ({
  submissionId,
  userRole = "JUDGE",
  onBack,
  onRerunEvaluation,
}) => {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submission, setSubmission] = useState<any>(null)
  const [session, setSession] = useState<any>(null)
  const [criteriaRows, setCriteriaRows] = useState<Array<{
    key: string
    criterion: string
    weight: number
    maxScore: number
    score: number
    comment: string
    aiObservation: string
  }>>([])
  const [overallComments, setOverallComments] = useState("")
  const [existingEval, setExistingEval] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [toast, setToast] = useState<{
    type: "success" | "error"
    text: string
  } | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await judgeApi.getEvaluationForm(submissionId)
      setSubmission(data.submission)
      setSession(data.latestSession)
      setExistingEval(data.judgeEvaluation)
      setOverallComments(data.judgeEvaluation?.overallComments || "")

      const savedCriteria = Array.isArray(data.judgeEvaluation?.criteriaScores)
        ? data.judgeEvaluation.criteriaScores
        : []

      const report = data.latestSession?.reportData || {}
      const reqSummary = report.requirementSummary || {}

      const merged = (data.criteria || []).map((c: any) => {
        const match = savedCriteria.find(
          (sc: any) => sc.key === c.key || sc.criterion === c.criterion,
        )

        let defaultObs =
          "Review AI report findings above before assigning score."
        if (c.criterion.toLowerCase().includes("requirement")) {
          defaultObs = `AI traced ${reqSummary.fulfilled ?? 0} fulfilled, ${
            reqSummary.partiallyFulfilled ?? 0
          } partial, ${reqSummary.notFulfilled ?? 0} missing requirements.`
        } else if (c.criterion.toLowerCase().includes("code")) {
          defaultObs =
            (report.codeQualityObservations &&
              report.codeQualityObservations[0]) ||
            defaultObs
        } else if (c.criterion.toLowerCase().includes("doc")) {
          defaultObs =
            (report.documentationObservations &&
              report.documentationObservations[0]) ||
            defaultObs
        }

        return {
          key: c.key,
          criterion: c.criterion,
          weight: c.weight,
          maxScore: match?.maxScore ?? c.maxScore ?? 100,
          score: match?.score ?? 0,
          comment: match?.comment ?? "",
          aiObservation: match?.aiObservation || defaultObs,
        }
      })

      setCriteriaRows(merged)
    } catch (err: any) {
      setError(err.message || "Failed to load AI Evaluation Report")
    } finally {
      setLoading(false)
    }
  }, [submissionId])

  useEffect(() => {
    loadData()
  }, [loadData])

  const isSubmitted = existingEval?.status === "SUBMITTED"
  const isOrganizer = userRole === "ADMIN" || userRole === "ORGANIZER"

  const totalWeight = criteriaRows.reduce(
    (acc, r) => acc + Number(r.weight || 0),
    0,
  )
  const weightScale = totalWeight > 0 ? 100 / totalWeight : 1
  const computedWeightedTotal = criteriaRows.reduce((acc, r) => {
    const max = Math.max(1, Number(r.maxScore || 100))
    const pct = (Math.min(max, Math.max(0, Number(r.score || 0))) / max) * 100
    return acc + pct * ((Number(r.weight || 0) * weightScale) / 100)
  }, 0)

  const handleScoreChange = (idx: number, val: number) => {
    setCriteriaRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const clamped = Math.min(
          row.maxScore,
          Math.max(0, isNaN(val) ? 0 : val),
        )
        return { ...row, score: clamped }
      }),
    )
  }

  const handleCommentChange = (idx: number, comment: string) => {
    setCriteriaRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, comment } : row)),
    )
  }

  const handleSave = async (action: "DRAFT" | "SUBMIT") => {
    setSaving(true)
    setToast(null)
    try {
      const res = await judgeApi.saveEvaluationForm(submissionId, {
        action,
        sessionId: session?.id,
        criteriaScores: criteriaRows,
        overallComments,
      })
      setExistingEval(res.evaluation)
      setShowConfirmModal(false)
      setToast({
        type: "success",
        text:
          action === "SUBMIT"
            ? "Final evaluation submitted and recorded."
            : "Draft evaluation saved.",
      })
    } catch (err: any) {
      setToast({
        type: "error",
        text: err.message || "Failed to save evaluation.",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleReopen = async () => {
    if (!existingEval?.id) return
    setSaving(true)
    try {
      const res = await judgeApi.reopenEvaluation(existingEval.id)
      setExistingEval(res.evaluation)
      setToast({
        type: "success",
        text: "Evaluation reopened for judge revision.",
      })
    } catch (err: any) {
      setToast({
        type: "error",
        text: err.message || "Failed to reopen evaluation.",
      })
    } finally {
      setSaving(false)
    }
  }

  const renderReqBadge = (status: string) => {
    switch (status) {
      case "FULFILLED":
        return (
          <Badge variant="success">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Fulfilled
          </Badge>
        )
      case "PARTIALLY_FULFILLED":
        return (
          <Badge variant="warning">
            <AlertTriangle className="w-3 h-3 mr-1" /> Partially Fulfilled
          </Badge>
        )
      case "NOT_FULFILLED":
        return (
          <Badge variant="danger">
            <XCircle className="w-3 h-3 mr-1" /> Not Fulfilled
          </Badge>
        )
      default:
        return (
          <Badge variant="neutral">
            <HelpCircle className="w-3 h-3 mr-1" /> Unable to Verify
          </Badge>
        )
    }
  }

  if (loading) {
    return (
      <div className="p-12 text-center font-mono text-xs text-[#92979D]">
        Loading AI Evaluation Report & Judging Rubric...
      </div>
    )
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-6 bg-[#111316] border border-[#FF5C5C]/40 rounded-xl font-mono text-xs space-y-3">
        <div className="text-[#FF5C5C] font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          <span>{error}</span>
        </div>
        <Button variant="secondary" size="sm" onClick={onBack}>
          Go Back
        </Button>
      </div>
    )
  }

  const report = session?.reportData || {}
  const reqEvaluations: any[] = session?.requirementEvaluations || []

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#292D32]">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="w-4 h-4" />}
            onClick={onBack}
          >
            Back
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-widest text-[#FF8A3D]">
                AI EVALUATION REPORT & SCORING
              </span>
              {session?.isSimulated && (
                <Badge variant="warning">SIMULATED DEMO</Badge>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold font-mono text-[#F5F5F2] uppercase">
              {submission?.teamName} &mdash; {submission?.problem?.code}
            </h1>
            <p className="text-xs font-mono text-[#92979D]">
              {submission?.problem?.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {submission?.repositoryUrl && (
            <a
              href={submission.repositoryUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181B1F] text-[#F5F5F2] border border-[#292D32] hover:border-[#FF6A1A]/50 text-xs font-mono"
            >
              <FolderGit2 className="w-3.5 h-3.5 text-[#FF6A1A]" />
              <span>REPO</span>
              <ExternalLink className="w-3 h-3 text-[#92979D]" />
            </a>
          )}
          {onRerunEvaluation && (
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCw className="w-3.5 h-3.5" />}
              onClick={() => onRerunEvaluation(submissionId)}
            >
              RE-RUN AI ANALYSIS
            </Button>
          )}
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
            toast.type === "success"
              ? "bg-[#45D483]/10 border-[#45D483]/30 text-[#45D483]"
              : "bg-[#FF5C5C]/10 border-[#FF5C5C]/30 text-[#FF5C5C]"
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Policy & Simulation Notices */}
      {session?.isSimulated && (
        <div className="p-4 rounded-xl bg-[#FFB547]/10 border border-[#FFB547]/30 flex items-start gap-3 font-mono text-xs text-[#FFB547]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Simulated Demonstration Notice:</strong> Local cloned source
            code was not available for this submission. Requirements without
            deterministic file evidence are marked <em>Unable to Verify</em>. No
            source inspection was fabricated.
          </div>
        </div>
      )}

      {/* AI Evaluation Report Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Detailed AI Report */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1-3. Repo Status, Structure, Languages & Technologies */}
          <Card
            title="1. Repository & Architecture Observations"
            badge={
              <Badge
                variant={
                  report.repositoryStatus?.hasRealRepoAccess
                    ? "success"
                    : "neutral"
                }
              >
                {report.repositoryStatus?.ingestionStatus || "CHECKED"}
              </Badge>
            }
          >
            <div className="space-y-4 font-mono text-xs">
              <div>
                <span className="text-[10px] uppercase text-[#92979D] block mb-1.5">
                  Detected Languages & Technologies
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(report.detectedLanguages || []).map(
                    (lang: any, i: number) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-[#181B1F] border border-[#292D32] text-[#F5F5F2]"
                      >
                        {lang.name} ({lang.fileCount})
                      </span>
                    ),
                  )}
                  {(report.detectedTechnologies || []).map(
                    (tech: string, i: number) => (
                      <span
                        key={`t-${i}`}
                        className="px-2 py-0.5 rounded bg-[#FF6A1A]/10 border border-[#FF6A1A]/30 text-[#FF8A3D]"
                      >
                        {tech}
                      </span>
                    ),
                  )}
                  {(!report.detectedLanguages ||
                    report.detectedLanguages.length === 0) &&
                    (!report.detectedTechnologies ||
                      report.detectedTechnologies.length === 0) && (
                      <span className="text-[#92979D]">
                        No language/framework metadata indexed.
                      </span>
                    )}
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase text-[#92979D] block mb-1.5">
                  Project Structure Observations
                </span>
                <ul className="space-y-1 text-[#F5F5F2]">
                  {(
                    report.structureObservations || [
                      "No structure observations recorded.",
                    ]
                  ).map((obs: string, i: number) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[#FF6A1A]">&bull;</span>
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#292D32]">
                <div>
                  <span className="text-[10px] uppercase text-[#92979D] flex items-center gap-1 mb-1">
                    <Code2 className="w-3.5 h-3.5 text-[#FF8A3D]" /> Code
                    Quality Observations
                  </span>
                  <ul className="space-y-1 text-[11px] text-[#92979D]">
                    {(report.codeQualityObservations || []).map(
                      (o: string, i: number) => (
                        <li key={i}>&bull; {o}</li>
                      ),
                    )}
                  </ul>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#92979D] flex items-center gap-1 mb-1">
                    <FileText className="w-3.5 h-3.5 text-[#38BDF8]" />{" "}
                    Documentation Observations
                  </span>
                  <ul className="space-y-1 text-[11px] text-[#92979D]">
                    {(report.documentationObservations || []).map(
                      (o: string, i: number) => (
                        <li key={i}>&bull; {o}</li>
                      ),
                    )}
                  </ul>
                </div>
              </div>
            </div>
          </Card>

          {/* 4-7. Requirement-by-Requirement Assessment */}
          <Card
            title="2. Requirement-by-Requirement Assessment"
            badge={
              <Badge variant="orange">{reqEvaluations.length} CHECKED</Badge>
            }
          >
            {reqEvaluations.length === 0 ? (
              <p className="font-mono text-xs text-[#92979D]">
                No requirements were evaluated in this session.
              </p>
            ) : (
              <div className="space-y-3">
                {reqEvaluations.map((req) => (
                  <div
                    key={req.id}
                    className="p-3.5 rounded-xl bg-[#08090B] border border-[#292D32] font-mono text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#F5F5F2]">
                        {req.requirementName}
                      </span>
                      <div className="flex items-center gap-2">
                        {req.confidence !== null &&
                          req.confidence !== undefined && (
                            <span className="text-[10px] text-[#92979D]">
                              Confidence:{" "}
                              <strong className="text-[#F5F5F2]">
                                {req.confidence}%
                              </strong>
                            </span>
                          )}
                        {renderReqBadge(req.status)}
                      </div>
                    </div>

                    {req.explanation && (
                      <p className="text-[11px] text-[#92979D] leading-relaxed">
                        {req.explanation}
                      </p>
                    )}

                    {req.evidence && (
                      <div className="text-[11px] text-[#45D483] bg-[#45D483]/5 border border-[#45D483]/20 rounded px-2.5 py-1.5">
                        <strong>Evidence:</strong> {req.evidence}
                      </div>
                    )}

                    {Array.isArray(req.fileReferences) &&
                      req.fileReferences.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {req.fileReferences.map((file: string, i: number) => (
                            <span
                              key={i}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-[#181B1F] border border-[#292D32] text-[#FF8A3D]"
                            >
                              {file}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* 10-11. Security & Runtime (Only if performed) */}
          {(report.securityCheckPerformed || report.runtimeTestPerformed) && (
            <Card title="3. Security & Runtime Verification">
              <div className="space-y-4 font-mono text-xs">
                {report.securityCheckPerformed && (
                  <div>
                    <span className="text-[10px] uppercase text-[#92979D] flex items-center gap-1.5 mb-2">
                      <Shield className="w-3.5 h-3.5 text-[#FF6A1A]" /> Security
                      Findings ({(report.securityFindings || []).length})
                    </span>
                    {(report.securityFindings || []).length === 0 ? (
                      <p className="text-[#45D483] text-[11px]">
                        Static security scan completed with 0 findings.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {report.securityFindings.slice(0, 6).map((f: any) => (
                          <div
                            key={f.id}
                            className="p-2.5 rounded-lg bg-[#08090B] border border-[#292D32]"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[#F5F5F2]">
                                {f.title}
                              </span>
                              <Badge
                                variant={
                                  f.severity === "CRITICAL"
                                    ? "danger"
                                    : "warning"
                                }
                              >
                                {f.severity}
                              </Badge>
                            </div>
                            {f.filePath && (
                              <span className="text-[10px] text-[#FF8A3D] block mt-0.5">
                                {f.filePath}
                                {f.lineNumber ? `:${f.lineNumber}` : ""}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {report.runtimeTestPerformed && (
                  <div className="pt-3 border-t border-[#292D32]">
                    <span className="text-[10px] uppercase text-[#92979D] flex items-center gap-1.5 mb-2">
                      <Terminal className="w-3.5 h-3.5 text-[#38BDF8]" />{" "}
                      Runtime Tests Executed (
                      {(report.runtimeTests || []).length})
                    </span>
                    <div className="space-y-1.5">
                      {report.runtimeTests.map((t: any) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between p-2 rounded bg-[#08090B] border border-[#292D32]"
                        >
                          <span className="text-[#F5F5F2]">{t.name}</span>
                          <Badge
                            variant={
                              t.status === "PASSED" ? "success" : "danger"
                            }
                          >
                            {t.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>

        {/* Right 5 Cols: Official Judge Scoring Interface */}
        <div className="lg:col-span-5 space-y-4">
          <Card
            title="Official Judge Scoring Desk"
            badge={
              isSubmitted ? (
                <Badge variant="success">
                  <Lock className="w-3 h-3 mr-1" /> SUBMITTED
                </Badge>
              ) : (
                <Badge variant="orange">
                  {existingEval?.status || "DRAFT"}
                </Badge>
              )
            }
          >
            <div className="space-y-4 font-mono text-xs">
              <div className="p-3 rounded-lg bg-[#181B1F] border border-[#292D32] flex items-start gap-2.5 text-[11px] text-[#92979D]">
                <Info className="w-4 h-4 text-[#FF8A3D] shrink-0 mt-0.5" />
                <span>
                  AI findings are advisory. You remain responsible for assigning
                  official scores, overriding observations, and submitting the
                  final evaluation.
                </span>
              </div>

              {/* Weighted Total Display */}
              <div className="p-4 rounded-xl bg-[#08090B] border border-[#FF6A1A]/40 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase text-[#92979D] block">
                    Calculated Weighted Score
                  </span>
                  <span className="text-[11px] text-[#92979D]">
                    Sum of (Score / Max &times; Weight)
                  </span>
                </div>
                <div className="text-3xl font-black text-[#FF6A1A]">
                  {computedWeightedTotal.toFixed(1)}
                  <span className="text-sm text-[#92979D]">/100</span>
                </div>
              </div>

              {/* Criteria Inputs */}
              <div className="space-y-3">
                {criteriaRows.map((row, idx) => (
                  <div
                    key={row.key}
                    className="p-3.5 rounded-xl bg-[#08090B] border border-[#292D32] space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#F5F5F2]">
                        {row.criterion}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#181B1F] text-[#FF8A3D] border border-[#292D32]">
                        Weight: {row.weight}%
                      </span>
                    </div>

                    <p className="text-[10px] text-[#92979D] italic">
                      AI Reference: {row.aiObservation}
                    </p>

                    <div className="flex items-center gap-2">
                      <label className="text-[10px] text-[#92979D] uppercase">
                        Score:
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={row.maxScore}
                        disabled={isSubmitted}
                        value={row.score}
                        onChange={(e) =>
                          handleScoreChange(idx, Number(e.target.value))
                        }
                        className="w-20 bg-[#111316] border border-[#292D32] rounded px-2 py-1 text-xs text-[#F5F5F2] font-bold outline-none focus:border-[#FF6A1A] disabled:opacity-60"
                      />
                      <span className="text-[11px] text-[#92979D]">
                        / {row.maxScore}
                      </span>
                    </div>

                    <input
                      type="text"
                      disabled={isSubmitted}
                      placeholder="Judge comments for this criterion..."
                      value={row.comment}
                      onChange={(e) => handleCommentChange(idx, e.target.value)}
                      className="w-full bg-[#111316] border border-[#292D32] rounded px-2.5 py-1.5 text-[11px] text-[#F5F5F2] placeholder-[#92979D]/60 outline-none focus:border-[#FF6A1A] disabled:opacity-60"
                    />
                  </div>
                ))}
              </div>

              {/* Overall Comments */}
              <div>
                <label className="text-[10px] uppercase text-[#92979D] block mb-1.5">
                  Overall Judge Feedback
                </label>
                <textarea
                  rows={3}
                  disabled={isSubmitted}
                  value={overallComments}
                  onChange={(e) => setOverallComments(e.target.value)}
                  placeholder="Enter final deliberation notes and feedback for the team..."
                  className="w-full bg-[#08090B] border border-[#292D32] rounded-xl p-3 text-xs text-[#F5F5F2] placeholder-[#92979D]/60 outline-none focus:border-[#FF6A1A] disabled:opacity-60"
                />
              </div>

              {/* Action Buttons */}
              {isSubmitted ? (
                <div className="p-3 rounded-xl bg-[#45D483]/10 border border-[#45D483]/30 text-[#45D483] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Final Evaluation Locked</span>
                    {existingEval?.submittedAt && (
                      <span className="text-[10px]">
                        {new Date(existingEval.submittedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {isOrganizer && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Unlock className="w-3.5 h-3.5" />}
                      loading={saving}
                      onClick={handleReopen}
                    >
                      Reopen Evaluation (Organizer)
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Save className="w-3.5 h-3.5" />}
                    loading={saving}
                    onClick={() => handleSave("DRAFT")}
                    className="flex-1"
                  >
                    Save Draft
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Award className="w-3.5 h-3.5" />}
                    disabled={saving}
                    onClick={() => setShowConfirmModal(true)}
                    className="flex-1"
                  >
                    Submit Final Evaluation
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Confirmation Modal before Final Submission */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111316] border border-[#292D32] rounded-2xl max-w-md w-full p-6 font-mono space-y-4">
            <h3 className="text-base font-bold text-[#F5F5F2] uppercase">
              Confirm Final Evaluation Submission
            </h3>
            <p className="text-xs text-[#92979D] leading-relaxed">
              You are about to submit a final weighted score of{" "}
              <strong className="text-[#FF6A1A]">
                {computedWeightedTotal.toFixed(1)}/100
              </strong>{" "}
              for{" "}
              <strong className="text-[#F5F5F2]">{submission?.teamName}</strong>
              . Once submitted, it cannot be edited unless reopened by an
              organizer.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowConfirmModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={saving}
                onClick={() => handleSave("SUBMIT")}
              >
                Confirm & Submit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AIEvaluationReportView
