import { useCallback, useEffect, useState } from 'react'
import { Search, Send } from 'lucide-react'
import StatusBadge from '../../components/StatusBadge'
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

// Field names match postingsController.mapPosting (id, companyId,
// companyName, title, description, location, department, positions, deadline,
// isOpen) and applicationsController.myApplications (application_id, status,
// applied_at, posting_title, posting_deadline, company_name).
export default function FindInternshipsPage() {
  const [query, setQuery] = useState('')
  const [postings, setPostings] = useState([])
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [applyState, setApplyState] = useState({}) // postingId -> {message, note, error, busy}

  const loadPostings = useCallback(async (q = '') => {
    setLoading(true)
    try {
      const data = await api(q ? `/postings?q=${encodeURIComponent(q)}` : '/postings')
      setPostings(data.postings || [])
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadApplications = useCallback(async () => {
    try {
      const data = await api('/applications/me')
      setApplications(data.applications || [])
    } catch {
      setApplications([])
    }
  }, [])

  useEffect(() => {
    loadPostings()
    loadApplications()
  }, [loadPostings, loadApplications])

  const startApply = (postingId) =>
    setApplyState((prev) => ({
      ...prev,
      [postingId]: { message: prev[postingId]?.message ?? '', note: '', error: '', busy: false },
    }))

  const setApplyMessage = (postingId, value) =>
    setApplyState((prev) => ({
      ...prev,
      [postingId]: { ...prev[postingId], message: value },
    }))

  const submitApply = async (postingId) => {
    setApplyState((prev) => ({
      ...prev,
      [postingId]: { ...prev[postingId], busy: true, error: '', note: '' },
    }))
    try {
      const state = applyState[postingId] || {}
      await api(`/postings/${postingId}/apply`, {
        method: 'POST',
        body: state.message?.trim() ? { message: state.message.trim() } : {},
      })
      setApplyState((prev) => ({
        ...prev,
        [postingId]: { ...prev[postingId], busy: false, note: 'Application submitted.' },
      }))
      loadApplications()
    } catch (err) {
      setApplyState((prev) => ({
        ...prev,
        [postingId]: {
          ...prev[postingId],
          busy: false,
          note: '',
          error: err.status === 409 ? err.message : err.message,
        },
      }))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Find an internship</CardTitle>
          <CardDescription>Open postings whose application deadline has not passed.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault()
              loadPostings(query.trim())
            }}
          >
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="posting-search">Search</Label>
              <Input
                id="posting-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Title, description or company name"
              />
            </div>
            <Button type="submit" variant="outline">
              <Search className="size-3.5" aria-hidden="true" />
              Search
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {loading && <p className="text-sm text-muted-foreground">Loading postings…</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {postings.map((posting) => {
          const state = applyState[posting.id]
          return (
            <Card key={posting.id} size="sm">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                  <span className="truncate">{posting.title}</span>
                  <span className="numerals-tabular text-xs text-muted-foreground">
                    {posting.positions} position{posting.positions === 1 ? '' : 's'}
                  </span>
                </CardTitle>
                <CardDescription>
                  {posting.companyName}
                  {posting.department ? ` · ${posting.department}` : ''}
                  {posting.location ? ` · ${posting.location}` : ''}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  {posting.description || 'No description provided.'}
                </p>
                <p className="numerals-tabular text-xs text-muted-foreground">
                  Apply before {posting.deadline}
                </p>
                {state ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor={`apply-message-${posting.id}`}>Message (optional)</Label>
                      <textarea
                        id={`apply-message-${posting.id}`}
                        rows={2}
                        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        value={state.message}
                        onChange={(e) => setApplyMessage(posting.id, e.target.value)}
                        placeholder="Why you are a good fit"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={state.busy} onClick={() => submitApply(posting.id)}>
                        <Send className="size-3.5" aria-hidden="true" />
                        {state.busy ? 'Sending…' : 'Send application'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setApplyState((prev) => {
                            const next = { ...prev }
                            delete next[posting.id]
                            return next
                          })
                        }
                      >
                        Cancel
                      </Button>
                    </div>
                    {state.error && <p className="text-xs text-red-700">{state.error}</p>}
                    {state.note && <p className="text-xs text-emerald-700">{state.note}</p>}
                  </div>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => startApply(posting.id)}>
                    Apply
                  </Button>
                )}
              </CardContent>
            </Card>
          )
        })}
        {!loading && postings.length === 0 && (
          <p className="text-sm text-muted-foreground">No open postings match your search.</p>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">My applications</CardTitle>
          <CardDescription>Status of every internship you have applied to.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {applications.length === 0 && (
            <p className="text-sm text-muted-foreground">You have not applied anywhere yet.</p>
          )}
          {applications.map((application) => (
            <div
              key={application.application_id}
              className="flex flex-col gap-1 rounded-lg border border-hairline p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{application.posting_title}</p>
                <p className="numerals-tabular text-xs text-muted-foreground">
                  {application.company_name} · applied {String(application.applied_at).slice(0, 10)}
                </p>
              </div>
              <StatusBadge status={application.status} />
            </div>
          ))}
        </CardContent>
        <CardFooter className="text-xs text-muted-foreground">
          Accepted applications create your internship record automatically.
        </CardFooter>
      </Card>
    </div>
  )
}
