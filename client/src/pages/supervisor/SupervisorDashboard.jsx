import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardCheck, FileCheck2, TriangleAlert, UsersRound } from 'lucide-react'
import StatusBadge from '../../components/StatusBadge'
import { Button } from '../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card'
import { api } from '../../api/client'

// Payloads follow supervisorController exactly:
// - GET /api/supervisor/internships -> { internships: [{id, companyName,
//   startDate, endDate, status, student: {fullName, universityId, section,
//   department}, approvedReports, overdueReports, evaluationSubmitted}] }
// - GET /api/supervisor/reports -> { reports: [{id, internshipId,
//   reportNumber, studentName, universityId, section, dueDate, status,
//   submittedAt, supervisorFeedback, reportTotal, isOverdue}] }
const STATUS_FILTERS = ['all', 'pending', 'approved', 'rejected', 'not_submitted']

function KpiCard({ icon: Icon, label, value }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Icon className="size-4" aria-hidden="true" />
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="numerals-tabular text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  )
}

export default function SupervisorDashboard() {
  const [internships, setInternships] = useState(null)
  const [reports, setReports] = useState(null)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [feedbackDrafts, setFeedbackDrafts] = useState({})
  const [decisionState, setDecisionState] = useState({}) // reportId -> {note, error, busy}

  const load = useCallback(async () => {
    try {
      const [internshipData, reportData] = await Promise.all([
        api('/supervisor/internships'),
        api('/supervisor/reports'),
      ])
      setInternships(internshipData.internships || [])
      setReports(reportData.reports || [])
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const pendingCount = useMemo(
    () => (reports || []).filter((report) => report.status === 'pending').length,
    [reports]
  )
  const overdueCount = useMemo(
    () => (internships || []).reduce((sum, item) => sum + Number(item.overdueReports || 0), 0),
    [internships]
  )

  const filteredReports = useMemo(
    () =>
      statusFilter === 'all'
        ? reports || []
        : (reports || []).filter((report) => report.status === statusFilter),
    [reports, statusFilter]
  )

  const decide = async (reportId, decision) => {
    const feedback = String(feedbackDrafts[reportId] ?? '').trim()
    if (decision === 'rejected' && !feedback) {
      setDecisionState((prev) => ({
        ...prev,
        [reportId]: {
          ...prev[reportId],
          error: 'Written feedback is required before rejecting a report.',
          note: '',
        },
      }))
      return
    }
    setDecisionState((prev) => ({
      ...prev,
      [reportId]: { ...prev[reportId], busy: true, error: '', note: '' },
    }))
    try {
      const body = { decision }
      if (feedback) body.supervisor_feedback = feedback
      const data = await api(`/supervisor/reports/${reportId}/decision`, {
        method: 'PATCH',
        body,
      })
      setDecisionState((prev) => ({
        ...prev,
        [reportId]: { ...prev[reportId], busy: false, note: data?.message || 'Updated.' },
      }))
      await load()
    } catch (err) {
      setDecisionState((prev) => ({
        ...prev,
        [reportId]: { ...prev[reportId], busy: false, note: '', error: err.message },
      }))
    }
  }

  if (error && !internships) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Supervisor portal</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard icon={UsersRound} label="Assigned interns" value={internships?.length ?? '—'} />
        <KpiCard icon={FileCheck2} label="Pending reports" value={pendingCount} />
        <KpiCard icon={TriangleAlert} label="Overdue reports" value={overdueCount} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <UsersRound className="size-4" aria-hidden="true" />
            Assigned interns
          </CardTitle>
          <CardDescription>
            Every intern assigned to you, with approved-report progress and evaluation status.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {(internships || []).length === 0 && (
            <p className="text-sm text-muted-foreground">No interns assigned to you yet.</p>
          )}
          {(internships || []).map((internship) => (
            <div
              key={internship.id}
              className="flex flex-col gap-2 rounded-lg border border-hairline p-3 xl:flex-row xl:items-center xl:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{internship.student?.fullName}</p>
                <p className="numerals-tabular flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>{internship.student?.universityId}</span>
                  <StatusBadge status={internship.student?.section} />
                  <StatusBadge status={internship.status} />
                  {internship.evaluationSubmitted ? (
                    <StatusBadge status="complete" />
                  ) : (
                    <span className="text-muted-foreground/70">evaluation pending</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="numerals-tabular text-sm">
                  {internship.approvedReports}/4 reports
                </span>
                {internship.overdueReports > 0 && <StatusBadge status="overdue" />}
                <Button
                  size="sm"
                  variant="outline"
                  render={
                    <Link
                      to={`/supervisor/evaluations/${internship.id}`}
                      aria-label={`Appraisal form for ${internship.student?.fullName}`}
                    />
                  }
                >
                  <ClipboardCheck className="size-3.5" aria-hidden="true" />
                  Appraisal form
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Report review queue</CardTitle>
          <CardDescription>
            Approve reports outright, or reject with written feedback the student must address.
          </CardDescription>
          <div className="flex flex-wrap gap-1.5 pt-1" role="tablist" aria-label="Report status filter">
            {STATUS_FILTERS.map((status) => (
              <Button
                key={status}
                size="xs"
                variant={statusFilter === status ? 'default' : 'outline'}
                onClick={() => setStatusFilter(status)}
              >
                {status === 'all' ? 'All' : status.replaceAll('_', ' ')}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {filteredReports.length === 0 && (
            <p className="text-sm text-muted-foreground">No reports match this filter.</p>
          )}
          {filteredReports.map((report) => {
            const state = decisionState[report.id] || {}
            return (
              <div key={report.id} className="flex flex-col gap-2 rounded-lg border border-hairline p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      Report #{report.reportNumber} — {report.studentName}
                    </p>
                    <p className="numerals-tabular text-xs text-muted-foreground">
                      {report.universityId} · total {report.reportTotal} h · due {report.dueDate}
                    </p>
                  </div>
                  <span className="flex items-center gap-1.5">
                    <StatusBadge status={report.status} />
                    {report.isOverdue && <StatusBadge status="overdue" />}
                  </span>
                </div>
                {report.supervisorFeedback && (
                  <p className="text-xs text-muted-foreground">
                    Previous feedback: {report.supervisorFeedback}
                  </p>
                )}
                {report.status === 'pending' && (
                  <div className="flex flex-col gap-2">
                    <textarea
                      rows={2}
                      className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      value={feedbackDrafts[report.id] ?? ''}
                      onChange={(e) =>
                        setFeedbackDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                      }
                      placeholder="Feedback for the student (required to reject)"
                      aria-label={`Feedback for report ${report.reportNumber}`}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={state.busy}
                        onClick={() => decide(report.id, 'approved')}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={state.busy}
                        onClick={() => decide(report.id, 'rejected')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                )}
                {state.error && <p className="text-xs text-red-700">{state.error}</p>}
                {state.note && <p className="text-xs text-emerald-700">{state.note}</p>}
              </div>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
