import React, { useState, useEffect, useCallback } from "react"
import {
  UserCheck,
  Users,
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  Trash2,
  Save,
  RefreshCw,
  Layers,
} from "lucide-react"
import { Card, Badge, Button } from "./CommonUI"
import { assignmentsApi } from "../services/api"

interface JudgeAssignmentManagementProps {
  onNavigate?: (view: string) => void
}

export const JudgeAssignmentManagement: React.FC<JudgeAssignmentManagementProps> =
  () => {
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [hackathons, setHackathons] = useState<any[]>([])
    const [selectedHackathonId, setSelectedHackathonId] = useState<string>("")
    const [judges, setJudges] = useState<any[]>([])
    const [problems, setProblems] = useState<any[]>([])
    const [selectedJudges, setSelectedJudges] =
      useState<Record<string, string>>({})
    const [savingProblemId, setSavingProblemId] = useState<string | null>(null)
    const [removingProblemId, setRemovingProblemId] = useState<string | null>(
      null,
    )
    const [feedbackMsg, setFeedbackMsg] = useState<{
      type: "success" | "error"
      text: string
    } | null>(null)

    const loadOverview = useCallback(async (hackathonId?: string) => {
      setLoading(true)
      setError(null)
      try {
        const data = await assignmentsApi.getOverview(hackathonId)
        setHackathons(data.hackathons || [])
        setSelectedHackathonId(data.selectedHackathonId || "")
        setJudges(data.judges || [])
        setProblems(data.problems || [])

        const initialMap: Record<string, string> = {}
        for (const p of data.problems || []) {
          initialMap[p.id] = p.assignment?.judgeUserId || ""
        }
        setSelectedJudges(initialMap)
      } catch (err: any) {
        setError(err.message || "Failed to load judge assignment overview")
      } finally {
        setLoading(false)
      }
    }, [])

    useEffect(() => {
      loadOverview()
    }, [loadOverview])

    const handleHackathonChange = (newHackathonId: string) => {
      setSelectedHackathonId(newHackathonId)
      loadOverview(newHackathonId)
    }

    const handleSaveAssignment = async (problemId: string) => {
      const judgeUserId = selectedJudges[problemId]
      if (!judgeUserId) {
        setFeedbackMsg({
          type: "error",
          text: "Please select a judge before saving.",
        })
        return
      }

      setSavingProblemId(problemId)
      setFeedbackMsg(null)
      try {
        await assignmentsApi.assignJudge(
          selectedHackathonId || null,
          problemId,
          judgeUserId,
        )
        setFeedbackMsg({
          type: "success",
          text: "Judge assignment saved successfully.",
        })
        await loadOverview(selectedHackathonId || undefined)
      } catch (err: any) {
        setFeedbackMsg({
          type: "error",
          text: err.message || "Failed to save assignment.",
        })
      } finally {
        setSavingProblemId(null)
      }
    }

    const handleRemoveAssignment = async (problemId: string) => {
      setRemovingProblemId(problemId)
      setFeedbackMsg(null)
      try {
        await assignmentsApi.removeAssignment(
          problemId,
          selectedHackathonId || null,
        )
        setFeedbackMsg({ type: "success", text: "Judge assignment removed." })
        await loadOverview(selectedHackathonId || undefined)
      } catch (err: any) {
        setFeedbackMsg({
          type: "error",
          text: err.message || "Failed to remove assignment.",
        })
      } finally {
        setRemovingProblemId(null)
      }
    }

    const getStatusBadge = (status: string) => {
      switch (status) {
        case "Completed":
          return <Badge variant="success">Completed</Badge>
        case "Evaluation In Progress":
          return (
            <Badge variant="orange" pulse>
              Evaluation In Progress
            </Badge>
          )
        case "Assigned":
          return <Badge variant="info">Assigned</Badge>
        default:
          return <Badge variant="neutral">Unassigned</Badge>
      }
    }

    const assignedCount = problems.filter((p) => p.assignment !== null).length
    const unassignedCount = problems.length - assignedCount

    return (
      <div className="space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#292D32]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-[#FF6A1A]" />
              <span className="text-xs font-mono uppercase tracking-widest text-[#FF8A3D]">
                ORGANIZER GOVERNANCE
              </span>
            </div>
            <h1 className="text-2xl font-bold font-mono text-[#F5F5F2] uppercase">
              Judge Assignment Management
            </h1>
            <p className="text-xs font-mono text-[#92979D]">
              Assign each problem statement to one active judge per hackathon.
              Judges can only evaluate assigned tracks.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {hackathons.length > 0 && (
              <select
                value={selectedHackathonId}
                onChange={(e) => handleHackathonChange(e.target.value)}
                className="bg-[#111316] border border-[#292D32] text-[#F5F5F2] rounded-lg px-3 py-2 text-xs font-mono outline-none focus:border-[#FF6A1A]"
              >
                {hackathons.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.status})
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
              }
              onClick={() => loadOverview(selectedHackathonId || undefined)}
              disabled={loading}
            >
              REFRESH
            </Button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedbackMsg && (
          <div
            className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
              feedbackMsg.type === "success"
                ? "bg-[#45D483]/10 border-[#45D483]/30 text-[#45D483]"
                : "bg-[#FF5C5C]/10 border-[#FF5C5C]/30 text-[#FF5C5C]"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedbackMsg.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedbackMsg.text}</span>
            </div>
            <button
              onClick={() => setFeedbackMsg(null)}
              className="underline text-[11px]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#92979D] uppercase">
                Problem Statements
              </span>
              <FileText className="w-4 h-4 text-[#FF6A1A]" />
            </div>
            <div className="mt-2 text-2xl font-black font-mono text-[#F5F5F2]">
              {problems.length}
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#92979D] uppercase">
                Assigned Tracks
              </span>
              <UserCheck className="w-4 h-4 text-[#45D483]" />
            </div>
            <div className="mt-2 text-2xl font-black font-mono text-[#45D483]">
              {assignedCount}
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#92979D] uppercase">
                Unassigned Tracks
              </span>
              <Clock className="w-4 h-4 text-[#FFB547]" />
            </div>
            <div className="mt-2 text-2xl font-black font-mono text-[#FFB547]">
              {unassignedCount}
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#92979D] uppercase">
                Active Judges
              </span>
              <Users className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <div className="mt-2 text-2xl font-black font-mono text-[#F5F5F2]">
              {judges.length}
            </div>
          </Card>
        </div>

        {/* Main Assignment Table */}
        <Card
          title="Problem-to-Judge Assignment Matrix"
          badge={<Badge variant="orange">{problems.length} TRACKS</Badge>}
        >
          {error ? (
            <div className="p-6 text-center font-mono text-xs text-[#FF5C5C] space-y-2">
              <AlertCircle className="w-6 h-6 mx-auto" />
              <p>{error}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => loadOverview(selectedHackathonId || undefined)}
              >
                Retry
              </Button>
            </div>
          ) : loading ? (
            <div className="p-8 text-center font-mono text-xs text-[#92979D]">
              Loading problem statements and registered judges...
            </div>
          ) : problems.length === 0 ? (
            <div className="p-8 text-center font-mono text-xs text-[#92979D] space-y-2">
              <Layers className="w-6 h-6 mx-auto text-[#92979D]/60" />
              <p>No problem statements found for this hackathon.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-[#292D32] text-[#92979D]">
                    <th className="pb-3 pr-3 uppercase">Problem Statement</th>
                    <th className="pb-3 pr-3 uppercase">Assigned Judge</th>
                    <th className="pb-3 pr-3 uppercase text-center">
                      Total Submissions
                    </th>
                    <th className="pb-3 pr-3 uppercase text-center">Pending</th>
                    <th className="pb-3 pr-3 uppercase text-center">
                      Completed
                    </th>
                    <th className="pb-3 pr-3 uppercase">Status</th>
                    <th className="pb-3 uppercase text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2227]">
                  {problems.map((prob) => {
                    const currentJudgeId = selectedJudges[prob.id] || ""
                    const existingJudgeId = prob.assignment?.judgeUserId || ""
                    const isDirty = currentJudgeId !== existingJudgeId

                    return (
                      <tr
                        key={prob.id}
                        className="hover:bg-[#181B1F]/50 transition-colors"
                      >
                        <td className="py-3.5 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FF6A1A]/15 text-[#FF8A3D] border border-[#FF6A1A]/30 font-bold">
                              {prob.code}
                            </span>
                            <span className="font-bold text-[#F5F5F2]">
                              {prob.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#92979D] mt-0.5 truncate max-w-[260px]">
                            {prob.category} &bull; {prob.difficulty}
                          </div>
                        </td>

                        <td className="py-3.5 pr-3">
                          <select
                            value={currentJudgeId}
                            onChange={(e) =>
                              setSelectedJudges((prev) => ({
                                ...prev,
                                [prob.id]: e.target.value,
                              }))
                            }
                            className="w-full min-w-[190px] bg-[#08090B] border border-[#292D32] text-[#F5F5F2] rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#FF6A1A]"
                          >
                            <option value="">-- Unassigned --</option>
                            {judges.map((j) => (
                              <option key={j.id} value={j.id}>
                                {j.name} ({j.email})
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3.5 pr-3 text-center font-bold text-[#F5F5F2]">
                          {prob.metrics.totalSubmissions}
                        </td>

                        <td className="py-3.5 pr-3 text-center font-bold text-[#FFB547]">
                          {prob.metrics.pendingEvaluations}
                        </td>

                        <td className="py-3.5 pr-3 text-center font-bold text-[#45D483]">
                          {prob.metrics.completedEvaluations}
                        </td>

                        <td className="py-3.5 pr-3">
                          {getStatusBadge(prob.assignmentStatus)}
                        </td>

                        <td className="py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant={isDirty ? "primary" : "secondary"}
                              size="sm"
                              icon={<Save className="w-3.5 h-3.5" />}
                              loading={savingProblemId === prob.id}
                              disabled={
                                !currentJudgeId || savingProblemId === prob.id
                              }
                              onClick={() => handleSaveAssignment(prob.id)}
                            >
                              Save Assignment
                            </Button>

                            {prob.assignment && (
                              <Button
                                variant="danger"
                                size="sm"
                                icon={<Trash2 className="w-3.5 h-3.5" />}
                                loading={removingProblemId === prob.id}
                                onClick={() => handleRemoveAssignment(prob.id)}
                                title="Remove Assignment"
                              >
                                Remove
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    )
  }

export default JudgeAssignmentManagement
