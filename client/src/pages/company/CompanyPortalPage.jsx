import { useCallback, useEffect, useState } from 'react'
import { Building2, CircleCheck, CircleX, Plus, ShieldAlert, UsersRound } from 'lucide-react'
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

const DEPARTMENT_ITEMS = [
  { value: '', label: 'Any department' },
  { value: 'Accounting', label: 'Accounting' },
  { value: 'Marketing Management', label: 'Marketing Management' },
  { value: 'Management', label: 'Management' },
  { value: 'Informatics', label: 'Informatics' },
  { value: 'THM', label: 'THM' },
  { value: 'Economics', label: 'Economics' },
]

// Contracts (all verified against the server controllers):
// - GET/PUT /api/company/profile: snake_case row, camelCase PUT body, never status.
// - GET /api/company/postings -> { postings: [{id, title, positions, deadline,
//   isOpen, department, location, description}] } (company-owned, newest first).
// - GET /api/company/supervisors -> { supervisors: [{id, fullName, email,
//   position}] } (never password_hash).
// - POST /api/company/supervisors body: fullName, email, password, position.
// - POST /api/postings body: title, description, location, department,
//   positions, deadline.
// - PATCH /api/applications/:applicationId/decision body: decision,
//   supervisorId, startDate, endDate.
export default function CompanyPortalPage() {
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState('')
  const [profileNote, setProfileNote] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)

  const [profileForm, setProfileForm] = useState({
    companyName: '',
    description: '',
    address: '',
    contactPerson: '',
    contactPhone: '',
  })

  const [supervisors, setSupervisors] = useState([])
  const [supervisorForm, setSupervisorForm] = useState({
    fullName: '',
    email: '',
    password: '',
    position: '',
    department: '',
  })
  const [supervisorNote, setSupervisorNote] = useState('')
  const [supervisorError, setSupervisorError] = useState('')
  const [supervisorBusy, setSupervisorBusy] = useState(false)

  const [postingForm, setPostingForm] = useState({
    title: '',
    description: '',
    location: '',
    department: '',
    positions: '1',
    deadline: '',
  })
  const [postingNote, setPostingNote] = useState('')
  const [postingError, setPostingError] = useState('')
  const [postingBusy, setPostingBusy] = useState(false)
  const [postings, setPostings] = useState([])

  const [lookupId, setLookupId] = useState('')
  const [applications, setApplications] = useState(null)
  const [applicationsError, setApplicationsError] = useState('')
  const [decisions, setDecisions] = useState({}) // applicationId -> {supervisorId, startDate, endDate, note, error, busy}

  const loadProfile = useCallback(async () => {
    try {
      const data = await api('/company/profile')
      const company = data.company
      setProfile(company)
      setProfileForm({
        companyName: company.company_name ?? '',
        description: company.description ?? '',
        address: company.address ?? '',
        contactPerson: company.contact_person ?? '',
        contactPhone: company.contact_phone ?? '',
      })
    } catch (err) {
      setProfileError(err.message)
    }
  }, [])

  const loadPostings = useCallback(async () => {
    try {
      const data = await api('/company/postings')
      setPostings(data.postings || [])
    } catch {
      setPostings([])
    }
  }, [])

  const loadSupervisors = useCallback(async () => {
    try {
      const data = await api('/company/supervisors')
      setSupervisors(data.supervisors || [])
    } catch {
      setSupervisors([])
    }
  }, [])

  useEffect(() => {
    loadProfile()
    loadPostings()
    loadSupervisors()
  }, [loadProfile, loadPostings, loadSupervisors])

  const saveProfile = async (event) => {
    event.preventDefault()
    setProfileError('')
    setProfileNote('')
    if (!profileForm.companyName.trim()) {
      setProfileError('Company name cannot be empty.')
      return
    }
    setProfileBusy(true)
    try {
      await api('/company/profile', {
        method: 'PUT',
        body: {
          companyName: profileForm.companyName.trim(),
          description: profileForm.description,
          address: profileForm.address,
          contactPerson: profileForm.contactPerson,
          contactPhone: profileForm.contactPhone,
        },
      })
      setProfileNote('Profile saved.')
      await loadProfile()
    } catch (err) {
      setProfileError(err.message)
    } finally {
      setProfileBusy(false)
    }
  }

  const addSupervisor = async (event) => {
    event.preventDefault()
    setSupervisorError('')
    setSupervisorNote('')
    if (!supervisorForm.fullName.trim() || !supervisorForm.position.trim()) {
      setSupervisorError('Full name and position are required.')
      return
    }
    if (supervisorForm.password.length < 6) {
      setSupervisorError('Password must be at least 6 characters.')
      return
    }
    setSupervisorBusy(true)
    try {
      const data = await api('/company/supervisors', {
        method: 'POST',
        body: {
          fullName: supervisorForm.fullName.trim(),
          email: supervisorForm.email.trim(),
          password: supervisorForm.password,
          position: supervisorForm.position.trim(),
          ...(supervisorForm.department ? { department: supervisorForm.department } : {}),
        },
      })
      setSupervisorNote(data?.message || 'Supervisor created.')
      setSupervisorForm({ fullName: '', email: '', password: '', position: '', department: '' })
      await loadSupervisors()
    } catch (err) {
      setSupervisorError(err.message)
    } finally {
      setSupervisorBusy(false)
    }
  }

  const createPosting = async (event) => {
    event.preventDefault()
    setPostingError('')
    setPostingNote('')
    if (!postingForm.title.trim()) {
      setPostingError('Title is required.')
      return
    }
    if (!postingForm.deadline) {
      setPostingError('A deadline is required.')
      return
    }
    const positions = Number(postingForm.positions || 1)
    if (!Number.isInteger(positions) || positions < 1) {
      setPostingError('Positions must be an integer of at least 1.')
      return
    }
    setPostingBusy(true)
    try {
      const data = await api('/postings', {
        method: 'POST',
        body: {
          title: postingForm.title.trim(),
          description: postingForm.description,
          location: postingForm.location,
          ...(postingForm.department ? { department: postingForm.department } : {}),
          positions,
          deadline: postingForm.deadline,
        },
      })
      setPostingNote(data?.message || 'Posting created.')
      setPostingForm({ title: '', description: '', location: '', department: '', positions: '1', deadline: '' })
      await loadPostings()
    } catch (err) {
      setPostingError(err.message)
    } finally {
      setPostingBusy(false)
    }
  }

  const closePosting = async (postingId) => {
    try {
      await api(`/postings/${postingId}/close`, { method: 'PATCH' })
      setPostingNote(`Posting #${postingId} closed.`)
      await loadPostings()
    } catch (err) {
      setPostingError(err.message)
    }
  }

  const loadApplications = async (postingId) => {
    setApplications(null)
    setApplicationsError('')
    try {
      const data = await api(`/postings/${postingId}/applications`)
      setApplications({ postingId, rows: data.applications || [] })
    } catch (err) {
      setApplicationsError(err.message)
    }
  }

  const decide = async (applicationId, decision) => {
    const state = decisions[applicationId] || {}
    if (decision === 'accepted') {
      if (!state.supervisorId || !state.startDate || !state.endDate) {
        setDecisions((prev) => ({
          ...prev,
          [applicationId]: {
            ...prev[applicationId],
            error: 'Select a supervisor and provide both dates to accept.',
            note: '',
          },
        }))
        return
      }
      if (String(state.startDate) >= String(state.endDate)) {
        setDecisions((prev) => ({
          ...prev,
          [applicationId]: {
            ...prev[applicationId],
            error: 'Start date must be before end date.',
            note: '',
          },
        }))
        return
      }
    }
    setDecisions((prev) => ({
      ...prev,
      [applicationId]: { ...prev[applicationId], busy: true, error: '', note: '' },
    }))
    try {
      const body =
        decision === 'accepted'
          ? {
              decision,
              supervisorId: Number(state.supervisorId),
              startDate: state.startDate,
              endDate: state.endDate,
            }
          : { decision }
      const data = await api(`/applications/${applicationId}/decision`, {
        method: 'PATCH',
        body,
      })
      setDecisions((prev) => ({
        ...prev,
        [applicationId]: { ...prev[applicationId], busy: false, note: data?.message || 'Updated.' },
      }))
      if (applications) loadApplications(applications.postingId)
    } catch (err) {
      setDecisions((prev) => ({
        ...prev,
        [applicationId]: { ...prev[applicationId], busy: false, note: '', error: err.message },
      }))
    }
  }

  const setDecisionField = (applicationId, key) => (event) =>
    setDecisions((prev) => ({
      ...prev,
      [applicationId]: { ...(prev[applicationId] || {}), [key]: event.target.value },
    }))

  if (profileError && !profile) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Company portal</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {profileError}
          </p>
        </CardContent>
      </Card>
    )
  }

  if (!profile) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Company portal</CardTitle>
          <CardDescription>Loading your company profile…</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const approvalBlocked = profile.status === 'pending' || profile.status === 'rejected'

  return (
    <div className="flex flex-col gap-4">
      {approvalBlocked && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Your company status is <strong>{profile.status}</strong>. Only coordinator-approved
            companies can publish internship openings (BR-11). Publishing stays unavailable until a
            coordinator approves your registration; you can still keep your profile ready.
          </span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <Building2 className="size-4" aria-hidden="true" />
            Company profile
            <StatusBadge status={profile.status} />
          </CardTitle>
          <CardDescription>
            Coordinator approval status: {profile.status}. Contact email {profile.email}.
          </CardDescription>
        </CardHeader>
        <form onSubmit={saveProfile} noValidate>
          <CardContent className="flex flex-col gap-3">
            {profileError && <p className="text-sm text-red-700">{profileError}</p>}
            {profileNote && <p className="text-sm text-emerald-700">{profileNote}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-name">Company name</Label>
                <Input
                  id="company-name"
                  value={profileForm.companyName}
                  onChange={(e) => setProfileForm((p) => ({ ...p, companyName: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-address">Address</Label>
                <Input
                  id="company-address"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="company-description">Description</Label>
                <textarea
                  id="company-description"
                  rows={3}
                  className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  value={profileForm.description}
                  onChange={(e) => setProfileForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-contact-person">Contact person</Label>
                <Input
                  id="company-contact-person"
                  value={profileForm.contactPerson}
                  onChange={(e) => setProfileForm((p) => ({ ...p, contactPerson: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="company-contact-phone">Contact phone</Label>
                <Input
                  id="company-contact-phone"
                  value={profileForm.contactPhone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, contactPhone: e.target.value }))}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Approval status is managed by the coordinator and can never be edited here.
            </p>
          </CardContent>
          <CardFooter className="mt-4">
            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? 'Saving…' : 'Save profile'}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <UsersRound className="size-4" aria-hidden="true" />
            Supervisors
          </CardTitle>
          <CardDescription>
            Add supervisors here, then assign one to each applicant you accept.
          </CardDescription>
        </CardHeader>
        <form onSubmit={addSupervisor} noValidate>
          <CardContent className="flex flex-col gap-3">
            {supervisorError && <p className="text-sm text-red-700">{supervisorError}</p>}
            {supervisorNote && <p className="text-sm text-emerald-700">{supervisorNote}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sup-name">Full name</Label>
                <Input
                  id="sup-name"
                  value={supervisorForm.fullName}
                  onChange={(e) => setSupervisorForm((p) => ({ ...p, fullName: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sup-email">Email</Label>
                <Input
                  id="sup-email"
                  type="email"
                  value={supervisorForm.email}
                  onChange={(e) => setSupervisorForm((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sup-password">Temporary password</Label>
                <Input
                  id="sup-password"
                  type="password"
                  minLength={6}
                  value={supervisorForm.password}
                  onChange={(e) => setSupervisorForm((p) => ({ ...p, password: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sup-position">Position</Label>
                <Input
                  id="sup-position"
                  value={supervisorForm.position}
                  onChange={(e) => setSupervisorForm((p) => ({ ...p, position: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sup-department">Department (optional)</Label>
                <select
                  id="sup-department"
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                  value={supervisorForm.department}
                  onChange={(e) => setSupervisorForm((p) => ({ ...p, department: e.target.value }))}
                >
                  {DEPARTMENT_ITEMS.map((item) => (
                    <option key={item.value || 'any'} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {supervisors.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {supervisors.map((supervisor) => (
                  <li key={supervisor.id} className="numerals-tabular">
                    #{supervisor.id} · {supervisor.fullName} — {supervisor.position || 'supervisor'}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          <CardFooter className="mt-4">
            <Button type="submit" disabled={supervisorBusy}>
              <Plus className="size-3.5" aria-hidden="true" />
              {supervisorBusy ? 'Creating…' : 'Create supervisor'}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <CircleCheck className="size-4" aria-hidden="true" />
            Postings manager
          </CardTitle>
          <CardDescription>
            Your postings persist here; create new ones, close filled ones, and review applicants.
          </CardDescription>
        </CardHeader>
        <form onSubmit={createPosting} noValidate>
          <CardContent className="flex flex-col gap-3">
            {postingError && <p className="text-sm text-red-700">{postingError}</p>}
            {postingNote && <p className="text-sm text-emerald-700">{postingNote}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="posting-title">Title</Label>
                <Input
                  id="posting-title"
                  value={postingForm.title}
                  onChange={(e) => setPostingForm((p) => ({ ...p, title: e.target.value }))}
                  disabled={approvalBlocked}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="posting-deadline">Deadline</Label>
                <Input
                  id="posting-deadline"
                  type="date"
                  value={postingForm.deadline}
                  onChange={(e) => setPostingForm((p) => ({ ...p, deadline: e.target.value }))}
                  disabled={approvalBlocked}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="posting-positions">Positions</Label>
                <Input
                  id="posting-positions"
                  type="number"
                  min={1}
                  step={1}
                  className="numerals-tabular"
                  value={postingForm.positions}
                  onChange={(e) => setPostingForm((p) => ({ ...p, positions: e.target.value }))}
                  disabled={approvalBlocked}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="posting-department">Department (optional)</Label>
                <select
                  id="posting-department"
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                  value={postingForm.department}
                  onChange={(e) => setPostingForm((p) => ({ ...p, department: e.target.value }))}
                  disabled={approvalBlocked}
                >
                  {DEPARTMENT_ITEMS.map((item) => (
                    <option key={item.value || 'any'} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="posting-location">Location (optional)</Label>
                <Input
                  id="posting-location"
                  value={postingForm.location}
                  onChange={(e) => setPostingForm((p) => ({ ...p, location: e.target.value }))}
                  disabled={approvalBlocked}
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="posting-description">Description</Label>
                <textarea
                  id="posting-description"
                  rows={3}
                  className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  value={postingForm.description}
                  onChange={(e) => setPostingForm((p) => ({ ...p, description: e.target.value }))}
                  disabled={approvalBlocked}
                />
              </div>
            </div>
            {approvalBlocked && (
              <p className="text-xs text-amber-800">
                Publishing is disabled until the coordinator approves your company.
              </p>
            )}

            <div className="mt-2 flex flex-col gap-2 border-t border-hairline pt-3">
              <div className="flex flex-col gap-1.5 sm:max-w-xs">
                <Label htmlFor="posting-lookup">Inspect any posting by ID</Label>
                <div className="flex gap-2">
                  <Input
                    id="posting-lookup"
                    inputMode="numeric"
                    className="numerals-tabular"
                    value={lookupId}
                    onChange={(e) => setLookupId(e.target.value)}
                    placeholder="e.g. 12"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!lookupId.trim()}
                    onClick={() => loadApplications(lookupId.trim())}
                  >
                    Load applicants
                  </Button>
                </div>
              </div>

              {postings.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {postings.map((posting) => (
                    <li
                      key={posting.id}
                      className="flex flex-col gap-2 rounded-lg border border-hairline p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          #{posting.id} · {posting.title}
                          {!posting.isOpen && (
                            <span className="ml-2 text-xs text-muted-foreground">(closed)</span>
                          )}
                        </p>
                        <p className="numerals-tabular text-xs text-muted-foreground">
                          {posting.positions} position(s) · deadline {posting.deadline}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => loadApplications(posting.id)}>
                          Applicants
                        </Button>
                        {posting.isOpen && (
                          <Button size="sm" variant="destructive" onClick={() => closePosting(posting.id)}>
                            <CircleX className="size-3.5" aria-hidden="true" />
                            Close posting
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {applicationsError && <p className="text-sm text-red-700">{applicationsError}</p>}

              {applications && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">
                    Applicants for posting #{applications.postingId}
                  </p>
                  {applications.rows.length === 0 && (
                    <p className="text-sm text-muted-foreground">No applications yet.</p>
                  )}
                  {applications.rows.map((application) => {
                    const state = decisions[application.application_id] || {}
                    return (
                      <div
                        key={application.application_id}
                        className="flex flex-col gap-2 rounded-lg border border-hairline p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{application.full_name}</p>
                            <p className="numerals-tabular text-xs text-muted-foreground">
                              {application.university_id} · {application.department} ·{' '}
                              <StatusBadge status={application.section} /> · applied{' '}
                              {String(application.applied_at).slice(0, 10)}
                            </p>
                          </div>
                          <StatusBadge status={application.status} />
                        </div>
                        {application.message && (
                          <p className="text-xs text-muted-foreground">“{application.message}”</p>
                        )}
                        {state.error && <p className="text-xs text-red-700">{state.error}</p>}
                        {state.note && <p className="text-xs text-emerald-700">{state.note}</p>}
                        {application.status === 'pending' && (
                          <div className="grid gap-2 sm:grid-cols-4">
                            <div className="flex flex-col gap-1">
                              <Label className="text-xs" htmlFor={`sup-id-${application.application_id}`}>
                                Supervisor
                              </Label>
                              {supervisors.length > 0 ? (
                                <select
                                  id={`sup-id-${application.application_id}`}
                                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                                  value={state.supervisorId ?? ''}
                                  onChange={setDecisionField(application.application_id, 'supervisorId')}
                                >
                                  <option value="">Select supervisor</option>
                                  {supervisors.map((supervisor) => (
                                    <option key={supervisor.id} value={String(supervisor.id)}>
                                      #{supervisor.id} · {supervisor.fullName}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <Input
                                  id={`sup-id-${application.application_id}`}
                                  inputMode="numeric"
                                  className="numerals-tabular"
                                  value={state.supervisorId ?? ''}
                                  onChange={setDecisionField(application.application_id, 'supervisorId')}
                                  placeholder="Add a supervisor first"
                                />
                              )}
                            </div>
                            <div className="flex flex-col gap-1">
                              <Label className="text-xs" htmlFor={`start-${application.application_id}`}>
                                Start date
                              </Label>
                              <Input
                                id={`start-${application.application_id}`}
                                type="date"
                                value={state.startDate ?? ''}
                                onChange={setDecisionField(application.application_id, 'startDate')}
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <Label className="text-xs" htmlFor={`end-${application.application_id}`}>
                                End date
                              </Label>
                              <Input
                                id={`end-${application.application_id}`}
                                type="date"
                                value={state.endDate ?? ''}
                                onChange={setDecisionField(application.application_id, 'endDate')}
                              />
                            </div>
                            <div className="flex flex-wrap items-end gap-2">
                              <Button
                                size="sm"
                                disabled={state.busy}
                                onClick={() => decide(application.application_id, 'accepted')}
                              >
                                Accept
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={state.busy}
                                onClick={() => decide(application.application_id, 'rejected')}
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </CardContent>
          <CardFooter className="mt-4">
            <Button type="submit" disabled={postingBusy || approvalBlocked}>
              <Plus className="size-3.5" aria-hidden="true" />
              {postingBusy ? 'Creating…' : 'Create posting'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
