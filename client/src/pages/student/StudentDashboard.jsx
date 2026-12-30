import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarRange, FilePlus2, PencilLine } from 'lucide-react'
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

// GET /api/reports/me payload (reportController.myReports):
//   { internship: {id, section, startDate, endDate, status, companyName},
//     trackRule: {dailyHours, weeklyTarget, biweeklyTarget, cumulativeTargets},
//     approvedHours, totalTarget, progressPercent, reports: [...] }
const CATEGORY_KEYS = [
  'observing_hrs',
  'planning_hrs',
  'assisting_hrs',
  'heading_hrs',
  'admin_hrs',
  'meeting_hrs',
  'misc_hrs',
]

function ReportSlotCard({ slot, report, internshipId }) {
  const exists = Boolean(report)
  const rejected = exists && report.status === 'rejected'
  const canCreate = !exists

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span>Report {slot}</span>
          <span className="flex items-center gap-1.5">
            {exists && <StatusBadge status={report.status} />}
            {exists && report.isOverdue && <StatusBadge status="overdue" />}
            {!exists && <StatusBadge status="not_submitted" />}
          </span>
        </CardTitle>
        <CardDescription>
          {exists
            ? `Due ${report.dueDate ?? '—'} · Total ${report.reportTotal} h · Expected cumulative ${report.expectedCumulative} h`
            : 'Not started yet.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {exists && (
          <dl className="grid gap-1 text-xs text-muted-foreground">
            <div className="flex justify-between gap-2">
              <dt>Week totals</dt>
              <dd className="numerals-tabular">
                H1 {report.h1} h · H2 {report.h2} h
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>Category sum</dt>
              <dd className="numerals-tabular">
                {CATEGORY_KEYS.reduce((sum, key) => sum + Number(report.categories?.[key] ?? 0), 0)} h
              </dd>
            </div>
            {report.deviationWarning && (
              <div className="text-amber-700">
                Hours deviate more than 5 h from the biweekly target.
              </div>
            )}
            {rejected && report.supervisorFeedback && (
              <div className="rounded-md border border-red-200 bg-red-50 p-2 text-red-800">
                Supervisor feedback: {report.supervisorFeedback}
              </div>
            )}
          </dl>
        )}
        {rejected && (
          <Button size="sm" variant="outline" render={<Link to={`/student/reports/${report.id}/edit`} />}>
            <PencilLine className="size-3.5" aria-hidden="true" />
            Revise &amp; resubmit
          </Button>
        )}
        {canCreate && internshipId && (
          <Button size="sm" render={<Link to={`/student/reports/new?report_number=${slot}`} />}>
            <FilePlus2 className="size-3.5" aria-hidden="true" />
            Submit report {slot}
          </Button>
        )}
        {!canCreate && !rejected && (
          <p className="text-xs text-muted-foreground">
            {report.status === 'approved'
              ? 'Approved hours count toward your track total.'
              : 'Awaiting supervisor review.'}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export default function StudentDashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const payload = await api('/reports/me')
        if (!cancelled) setData(payload)
      } catch (err) {
        if (!cancelled) {
          if (err.status === 404) setNotFound(true)
          else setError(err.message)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Reports dashboard</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        </CardContent>
      </Card>
    )
  }

  if (notFound || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Reports dashboard</CardTitle>
          <CardDescription>
            {notFound
              ? 'No internship is linked to your account yet. Browse open postings to get started.'
              : 'Loading your internship…'}
          </CardDescription>
        </CardHeader>
        {notFound && (
          <CardContent>
            <Button render={<Link to="/student/internships" />}>Find an internship</Button>
          </CardContent>
        )}
      </Card>
    )
  }

  const { internship, trackRule, reports, approvedHours, totalTarget, progressPercent } = data
  const byNumber = new Map((reports || []).map((r) => [r.reportNumber, r]))
  const supervisorName =
    internship?.supervisor?.fullName || internship?.supervisorName || null

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            Internship summary
            <StatusBadge status={internship.section} />
            <StatusBadge status={internship.status} />
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <CalendarRange className="size-3.5" aria-hidden="true" />
              {internship.startDate ?? '—'} → {internship.endDate ?? 'open'}
            </span>
            <span>{internship.companyName ?? 'Company not set'}</span>
            <span>
              Supervisor:{' '}
              {supervisorName ? supervisorName : <span className="text-muted-foreground/70">not listed</span>}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">Approved hours</span>
              <span className="numerals-tabular text-sm text-muted-foreground">
                {approvedHours} / {totalTarget} h ({progressPercent}%)
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={approvedHours}
              aria-valuemin={0}
              aria-valuemax={totalTarget}
            >
              <div
                className="h-full rounded-full bg-navy"
                style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Section target {totalTarget} h · biweekly target {trackRule?.biweeklyTarget} h ·{' '}
              {trackRule?.dailyHours} h/day.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((slot) => (
          <ReportSlotCard
            key={slot}
            slot={slot}
            report={byNumber.get(slot)}
            internshipId={internship?.id}
          />
        ))}
      </div>
    </div>
  )
}
