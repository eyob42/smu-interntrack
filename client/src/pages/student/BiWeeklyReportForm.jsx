import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Save, TriangleAlert } from 'lucide-react'
import StatusBadge from '../../components/StatusBadge'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../../components/ui/card'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { api } from '../../api/client'

// POST /api/reports body (reportController.submitReport) uses exactly these
// keys: internship_id, report_number, week1_activities, week2_activities,
// hours_per_day[10], the seven *_hrs categories, misc_description, the three
// narratives, and due_date. PUT /api/reports/:reportId takes the same payload
// minus internship_id/report_number (the rejected report keeps its identity).
const CATEGORIES = [
  { key: 'observing_hrs', label: 'Observing' },
  { key: 'planning_hrs', label: 'Planning' },
  { key: 'assisting_hrs', label: 'Assisting' },
  { key: 'heading_hrs', label: 'Heading' },
  { key: 'admin_hrs', label: 'Admin' },
  { key: 'meeting_hrs', label: 'Meetings' },
  { key: 'misc_hrs', label: 'Misc' },
]

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

function numberOrZero(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function distribute(total, count) {
  const per = round1(total / count)
  return Array.from({ length: count }, (_, index) =>
    index === count - 1 ? round1(total - per * (count - 1)) : per
  )
}

export default function BiWeeklyReportForm() {
  const { reportId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const isEdit = Boolean(reportId)

  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState([])
  const [busy, setBusy] = useState(false)

  const [reportNumber, setReportNumber] = useState(null)
  const [dueDate, setDueDate] = useState('')
  const [week1Activities, setWeek1Activities] = useState('')
  const [week2Activities, setWeek2Activities] = useState('')
  const [hoursPerDay, setHoursPerDay] = useState(Array(10).fill(''))
  const [categories, setCategories] = useState(Object.fromEntries(CATEGORIES.map((c) => [c.key, ''])))
  const [miscDescription, setMiscDescription] = useState('')
  const [reflection, setReflection] = useState('')
  const [meetingsAndReadings, setMeetingsAndReadings] = useState('')
  const [courseFeedback, setCourseFeedback] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await api('/reports/me')
        if (cancelled) return

        const reports = data.reports || []
        const existing = isEdit ? reports.find((r) => String(r.id) === String(reportId)) : null
        if (isEdit && !existing) {
          setError('Report not found.')
          setLoading(false)
          return
        }
        if (isEdit && existing.status !== 'rejected') {
          setError('Only rejected reports can be revised and resubmitted.')
          setLoading(false)
          return
        }

        const nextNumber = existing
          ? existing.reportNumber
          : Math.min(4, Math.max(1, Number(searchParams.get('report_number')) || reports.length + 1))

        setMeta(data)
        setReportNumber(nextNumber)
        // due_date is server-assigned from the slot; display read-only from
        // the existing slot or the reports/me response (never sent as user input).
        setDueDate(existing ? existing.dueDate : (reports.find(r => r.reportNumber === nextNumber)?.dueDate ?? ''))
        setWeek1Activities(existing?.week1Activities ?? '')
        setWeek2Activities(existing?.week2Activities ?? '')
        setReflection(existing?.reflection ?? '')
        setMeetingsAndReadings(existing?.meetingsAndReadings ?? '')
        setCourseFeedback(existing?.courseFeedback ?? '')
        setMiscDescription(existing?.miscDescription ?? '')
        setCategories((prev) => {
          const merged = { ...prev }
          for (const { key } of CATEGORIES) {
            merged[key] = existing ? String(existing.categories?.[key] ?? 0) : ''
          }
          return merged
        })
        setHoursPerDay(
          existing
            ? Array.isArray(existing.hours_per_day) &&
              existing.hours_per_day.length === 10
              ? existing.hours_per_day.map(String)
              : [...distribute(existing.h1, 5), ...distribute(existing.h2, 5)].map(String)
            : Array.from({ length: 10 }, () => String(data.trackRule?.dailyHours ?? 8))
        )
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reportId, searchParams, isEdit])

  const live = useMemo(() => {
    const nums = hoursPerDay.map(numberOrZero)
    const h1 = round1(nums.slice(0, 5).reduce((a, b) => a + b, 0))
    const h2 = round1(nums.slice(5, 10).reduce((a, b) => a + b, 0))
    const reportTotal = round1(h1 + h2)
    const categoryTotal = round1(
      CATEGORIES.reduce((sum, { key }) => sum + numberOrZero(categories[key]), 0)
    )
    const balanced = Math.abs(categoryTotal - reportTotal) <= 0.005
    const biweeklyTarget = meta?.trackRule?.biweeklyTarget ?? null
    const projectedCumulative = round1((meta?.approvedHours ?? 0) + reportTotal)
    return {
      h1,
      h2,
      reportTotal,
      categoryTotal,
      balanced,
      biweeklyTarget,
      projectedCumulative,
      deviation:
        biweeklyTarget !== null ? Math.abs(reportTotal - biweeklyTarget) > 5 : false,
    }
  }, [hoursPerDay, categories, meta])

  const setDay = (index) => (event) =>
    setHoursPerDay((prev) => prev.map((value, i) => (i === index ? event.target.value : value)))

  const setCategory = (key) => (event) =>
    setCategories((prev) => ({ ...prev, [key]: event.target.value }))

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Biweekly report</CardTitle>
          <CardDescription>Loading report data…</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (error && !meta) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Biweekly report</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        </CardContent>
      </Card>
    )
  }

  const expectedCumulative =
    meta?.trackRule?.cumulativeTargets?.[String(reportNumber)] ??
    meta?.trackRule?.cumulativeTargets?.[reportNumber] ??
    null

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFieldErrors([])
    if (!live.balanced) {
      setError(
        `The 7 category hours (${live.categoryTotal} h) must equal H1 + H2 (${live.reportTotal} h).`
      )
      return
    }
    if (!reflection.trim() || !meetingsAndReadings.trim() || !courseFeedback.trim()) {
      setError('Reflection, meetings & readings, and course feedback are all required.')
      return
    }

    const shared = {
      week1_activities: week1Activities,
      week2_activities: week2Activities,
      hours_per_day: hoursPerDay.map(numberOrZero),
      misc_description: miscDescription,
      reflection: reflection.trim(),
      meetings_and_readings: meetingsAndReadings.trim(),
      course_feedback: courseFeedback.trim(),
      ...Object.fromEntries(
        CATEGORIES.map(({ key }) => [key, numberOrZero(categories[key])])
      ),
    }

    setBusy(true)
    try {
      if (isEdit) {
        await api(`/reports/${reportId}`, { method: 'PUT', body: { ...shared } })
      } else {
        await api('/reports', {
          method: 'POST',
          body: {
            ...shared,
            internship_id: meta.internship.id,
            report_number: Number(reportNumber),
            // due_date is intentionally NOT sent — the server uses the
            // pre-assigned slot due_date and ignores any client-supplied value.
          },
        })
      }
      navigate('/student', { replace: true })
    } catch (err) {
      setError(err.message)
      setFieldErrors(err.errors || [])
      if (err.status === 409) setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="w-full max-w-3xl">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          {isEdit ? `Revise report ${reportNumber}` : `Submit report ${reportNumber}`}
          {meta?.internship?.section && <StatusBadge status={meta.internship.section} />}
        </CardTitle>
        <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
          <span>Section: {meta.internship.section}</span>
          <span className="numerals-tabular">
            Expected cumulative target: {expectedCumulative ?? '—'} h
          </span>
          {dueDate && (
            <span>
              Due: <span className="numerals-tabular font-medium">{dueDate}</span>
              {' '}<span className="text-muted-foreground/70">(server-assigned)</span>
            </span>
          )}
        </CardDescription>
      </CardHeader>

      <form onSubmit={handleSubmit} noValidate>
        <CardContent className="flex flex-col gap-5">
          {(error || fieldErrors.length > 0) && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p>{error}</p>
              {fieldErrors.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {fieldErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* due_date is read-only: set by the server when the internship is
              created. It is displayed above and never editable. */}

          {[1, 2].map((weekIndex) => (
            <fieldset key={weekIndex} className="flex flex-col gap-2 rounded-lg border border-hairline p-3">
              <legend className="px-1 text-sm font-medium">Week {weekIndex} activities</legend>
              <textarea
                className="min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                rows={2}
                value={weekIndex === 1 ? week1Activities : week2Activities}
                onChange={(e) =>
                  weekIndex === 1 ? setWeek1Activities(e.target.value) : setWeek2Activities(e.target.value)
                }
                placeholder={`What you did across week ${weekIndex} (Mon–Fri)`}
                aria-label={`Week ${weekIndex} activities`}
              />
              <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:grid-cols-5">
                {DAY_LABELS.map((day, dayIndex) => {
                  const inputIndex = (weekIndex - 1) * 5 + dayIndex
                  return (
                    <div key={`${weekIndex}-${day}`} className="flex flex-col gap-1">
                      <Label className="text-xs" htmlFor={`hours-${inputIndex}`}>
                        {day} (h)
                      </Label>
                      <Input
                        id={`hours-${inputIndex}`}
                        type="number"
                        min={0}
                        step="0.5"
                        inputMode="decimal"
                        className="numerals-tabular"
                        value={hoursPerDay[inputIndex] ?? ''}
                        onChange={setDay(inputIndex)}
                      />
                    </div>
                  )
                })}
              </div>
            </fieldset>
          ))}

          <div className="grid gap-2 rounded-lg border border-hairline p-3 sm:grid-cols-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground sm:col-span-4">
              Live hour math
            </p>
            <p className="text-sm">
              H1: <span className="numerals-tabular font-medium">{live.h1} h</span>
            </p>
            <p className="text-sm">
              H2: <span className="numerals-tabular font-medium">{live.h2} h</span>
            </p>
            <p className="text-sm">
              Report total:{' '}
              <span className="numerals-tabular font-medium">{live.reportTotal} h</span>
            </p>
            <p className="text-sm">
              Projected cumulative:{' '}
              <span className="numerals-tabular font-medium">{live.projectedCumulative} h</span>
            </p>
            {live.deviation && (
              <p className="flex items-center gap-1 text-xs text-amber-800 sm:col-span-4">
                <TriangleAlert className="size-3.5" aria-hidden="true" />
                Deviating more than 5 h from the {live.biweeklyTarget} h biweekly target.
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-2 rounded-lg border border-hairline p-3">
            <legend className="flex items-center gap-2 px-1 text-sm font-medium">
              OF/CIU/004 category hours
              <Badge variant={live.balanced ? 'secondary' : 'destructive'}>
                {live.balanced ? 'Balanced' : 'Mismatch'}
              </Badge>
            </legend>
            <div className="grid gap-2 sm:grid-cols-4">
              {CATEGORIES.map(({ key, label }) => (
                <div key={key} className="flex flex-col gap-1">
                  <Label className="text-xs" htmlFor={`cat-${key}`}>
                    {label}
                  </Label>
                  <Input
                    id={`cat-${key}`}
                    type="number"
                    min={0}
                    step="0.5"
                    inputMode="decimal"
                    className="numerals-tabular"
                    value={categories[key] ?? ''}
                    onChange={setCategory(key)}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Category sum <span className="numerals-tabular">{live.categoryTotal} h</span> must
              equal H1 + H2 <span className="numerals-tabular">{live.reportTotal} h</span>.
            </p>
            <div className="flex flex-col gap-1">
              <Label htmlFor="misc-description">Misc description</Label>
              <Input
                id="misc-description"
                value={miscDescription}
                onChange={(e) => setMiscDescription(e.target.value)}
                placeholder="What the misc hours covered (optional)"
              />
            </div>
          </fieldset>

          {[
            { id: 'reflection', label: 'Reflection', value: reflection, set: setReflection },
            {
              id: 'meetings-readings',
              label: 'Meetings & readings',
              value: meetingsAndReadings,
              set: setMeetingsAndReadings,
            },
            {
              id: 'course-feedback',
              label: 'Course feedback',
              value: courseFeedback,
              set: setCourseFeedback,
            },
          ].map((field) => (
            <div key={field.id} className="flex flex-col gap-1.5">
              <Label htmlFor={field.id}>{field.label}</Label>
              <textarea
                id={field.id}
                rows={3}
                className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                value={field.value}
                onChange={(e) => field.set(e.target.value)}
                required
              />
            </div>
          ))}
        </CardContent>

        <CardFooter className="mt-4 gap-2">
          <Button type="submit" disabled={busy || !live.balanced}>
            <Save className="size-3.5" aria-hidden="true" />
            {busy ? 'Submitting…' : isEdit ? 'Resubmit report' : 'Submit report'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => navigate('/student')}>
            Back to dashboard
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
