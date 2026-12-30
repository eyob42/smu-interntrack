import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Save } from 'lucide-react'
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
import { APPRAISAL_AREAS } from '../../config/appraisalAreas'

// Matches evaluationRoutes/evaluationController exactly:
// - POST /api/evaluations body: { internship_id, period_from, period_to,
//   ratings: { area_01_appearance: 1..5 | null, ... all 23 keys ... },
//   areas_of_strength, areas_to_improve } — no grade field anywhere.
// - GET /api/evaluations/internship/:internshipId returns
//   { evaluation: { ratings, periodFrom, periodTo, areasOfStrength,
//   areasToImprove, submittedAt } } or 404 when not yet submitted.
const RATING_OPTIONS = [
  { value: '1', label: '1 — Poor' },
  { value: '2', label: '2 — Fair' },
  { value: '3', label: '3 — Satisfactory' },
  { value: '4', label: '4 — Good' },
  { value: '5', label: '5 — Excellent' },
]

export default function AppraisalFormPage() {
  const { internshipId } = useParams()
  const [existing, setExisting] = useState(null)
  const [missing, setMissing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState([])
  const [busy, setBusy] = useState(false)

  const [ratings, setRatings] = useState(
    Object.fromEntries(APPRAISAL_AREAS.map(({ key }) => [key, 'na']))
  )
  const [periodFrom, setPeriodFrom] = useState('')
  const [periodTo, setPeriodTo] = useState('')
  const [strengths, setStrengths] = useState('')
  const [improvements, setImprovements] = useState('')

  const loadExisting = useCallback(async () => {
    try {
      const data = await api(`/evaluations/internship/${internshipId}`)
      setExisting(data.evaluation)
      setMissing(false)
      return true
    } catch (err) {
      if (err.status === 404) {
        setMissing(true)
        return false
      }
      setError(err.message)
      return false
    }
  }, [internshipId])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await loadExisting()
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [loadExisting])

  const setRating = (key, value) =>
    setRatings((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFieldErrors([])
    if (!periodFrom || !periodTo) {
      setError('Both period dates are required.')
      return
    }
    if (String(periodFrom) > String(periodTo)) {
      setError('period_from must be on or before period_to.')
      return
    }
    if (!strengths.trim() || !improvements.trim()) {
      setError('Areas of strength and areas to improve are both required.')
      return
    }

    setBusy(true)
    try {
      await api('/evaluations', {
        method: 'POST',
        body: {
          internship_id: Number(internshipId),
          period_from: periodFrom,
          period_to: periodTo,
          ratings: Object.fromEntries(
            APPRAISAL_AREAS.map(({ key }) => [key, ratings[key] === 'na' ? null : Number(ratings[key])])
          ),
          areas_of_strength: strengths.trim(),
          areas_to_improve: improvements.trim(),
        },
      })
      await loadExisting()
    } catch (err) {
      setError(err.status === 409 ? 'An evaluation for this internship already exists.' : err.message)
      setFieldErrors(err.errors || [])
      if (err.status === 409) await loadExisting()
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">CIU appraisal form</CardTitle>
          <CardDescription>Loading evaluation status…</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (existing) {
    return (
      <Card className="w-full max-w-3xl">
        <CardHeader>
          <CardTitle className="text-lg">Submitted appraisal (read-only)</CardTitle>
          <CardDescription>
            Period {existing.periodFrom} → {existing.periodTo} · submitted{' '}
            <span className="numerals-tabular">{String(existing.submittedAt).slice(0, 10)}</span>.
            Internships complete once all 4 reports are approved; no grade is stored.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="grid gap-2 sm:grid-cols-2">
            {APPRAISAL_AREAS.map(({ key, label }) => (
              <li key={key} className="flex items-center justify-between gap-2 rounded-lg border border-hairline px-3 py-1.5">
                <span className="text-sm">{label}</span>
                <span className="numerals-tabular text-sm font-medium">
                  {existing.ratings?.[key] === null || existing.ratings?.[key] === undefined
                    ? 'N/A'
                    : `${existing.ratings[key]}/5`}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Areas of strength</p>
            <p className="text-sm text-muted-foreground">{existing.areasOfStrength}</p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Areas to improve</p>
            <p className="text-sm text-muted-foreground">{existing.areasToImprove}</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!missing) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">CIU appraisal form</CardTitle>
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
    <Card className="w-full max-w-3xl">
      <CardHeader>
        <CardTitle className="text-lg">CIU appraisal form</CardTitle>
        <CardDescription>
          Rate all 23 areas from 1 to 5, or choose N/A where an area does not apply.
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit} noValidate>
        <CardContent className="flex flex-col gap-4">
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="period-from">Period from</Label>
              <Input
                id="period-from"
                type="date"
                value={periodFrom}
                onChange={(e) => setPeriodFrom(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="period-to">Period to</Label>
              <Input
                id="period-to"
                type="date"
                value={periodTo}
                onChange={(e) => setPeriodTo(e.target.value)}
                required
              />
            </div>
          </div>

          <fieldset className="flex flex-col gap-2 rounded-lg border border-hairline p-3">
            <legend className="px-1 text-sm font-medium">Appraisal areas (1–5 or N/A)</legend>
            <ul className="grid gap-2 sm:grid-cols-2">
              {APPRAISAL_AREAS.map(({ key, label }, index) => (
                <li key={key} className="flex flex-col gap-1">
                  <Label className="text-xs" htmlFor={`rating-${key}`}>
                    {String(index + 1).padStart(2, '0')}. {label}
                  </Label>
                  <select
                    id={`rating-${key}`}
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                    value={ratings[key]}
                    onChange={(e) => setRating(key, e.target.value)}
                  >
                    <option value="na">N/A</option>
                    {RATING_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="areas-strength">Areas of strength</Label>
            <textarea
              id="areas-strength"
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              value={strengths}
              onChange={(e) => setStrengths(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="areas-improve">Areas to improve</Label>
            <textarea
              id="areas-improve"
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              value={improvements}
              onChange={(e) => setImprovements(e.target.value)}
              required
            />
          </div>
        </CardContent>
        <CardFooter className="mt-4">
          <Button type="submit" disabled={busy}>
            <Save className="size-3.5" aria-hidden="true" />
            {busy ? 'Submitting…' : 'Submit appraisal'}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
