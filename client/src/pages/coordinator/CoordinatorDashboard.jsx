import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, Plus, TriangleAlert, UserPlus, UsersRound } from 'lucide-react'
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

const DEPARTMENTS = [
  'Accounting',
  'Marketing Management',
  'Management',
  'Informatics',
  'THM',
  'Economics',
]

const STATUS_OPTIONS = [
  'not_started',
  'active',
  'evaluation_pending',
  'complete',
  'incomplete',
  'overdue',
]

// Field names match the backend payloads exactly:
// - dashboard interns: student.fullName/universityId/section, company.name,
//   approvedReports, approvedHours, totalTarget, progressPercent,
//   evaluationSubmitted, isOverdue, status
// - dashboard summary: totalActiveInterns, onTrackCount, overdueCount,
//   completeCount, pendingCompaniesCount
// - pending companies rows: company_id, company_name, full_name, email,
//   contact_person, address, status
function KpiCard({ label, value }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="text-sm">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="numerals-tabular text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  )
}

function ModalDrawer({ title, description, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-foreground/50" onClick={onClose} aria-hidden="true" />
      <Card className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-b-none sm:rounded-b-xl">
        <CardHeader>
          <CardTitle className="text-lg">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {children}
      </Card>
    </div>
  )
}

export default function CoordinatorDashboard() {
  const [filters, setFilters] = useState({ section: '', company: '', status: '' })
  const [data, setData] = useState(null)
  const [pendingCompanies, setPendingCompanies] = useState([])
  const [error, setError] = useState('')
  const [companyNotes, setCompanyNotes] = useState({}) // companyId -> note/error
  const [drawer, setDrawer] = useState(null) // 'internship' | 'user'
  const [drawerError, setDrawerError] = useState('')
  const [drawerNote, setDrawerNote] = useState('')
  const [drawerBusy, setDrawerBusy] = useState(false)

  const [internshipForm, setInternshipForm] = useState({
    studentId: '',
    supervisorId: '',
    companyName: '',
    startDate: '',
    endDate: '',
  })
  const [userForm, setUserForm] = useState({
    accountType: 'student',
    fullName: '',
    email: '',
    password: '',
    universityId: '',
    department: '',
    section: 'regular',
    year: '',
    position: '',
    companyId: '',
    companyName: '',
  })

  const loadDashboard = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (filters.section) params.set('section', filters.section)
      if (filters.company.trim()) params.set('company', filters.company.trim())
      if (filters.status) params.set('status', filters.status)
      const suffix = params.toString() ? `?${params.toString()}` : ''
      setData(await api(`/coordinator/dashboard${suffix}`))
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [filters])

  const loadPendingCompanies = useCallback(async () => {
    try {
      const payload = await api('/coordinator/companies?status=pending')
      setPendingCompanies(payload.companies || [])
    } catch {
      setPendingCompanies([])
    }
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  useEffect(() => {
    loadPendingCompanies()
  }, [loadPendingCompanies])

  const decideCompany = async (companyId, decision) => {
    setCompanyNotes((prev) => ({ ...prev, [companyId]: { busy: true, note: '', error: '' } }))
    try {
      const data = await api(`/coordinator/companies/${companyId}/decision`, {
        method: 'PATCH',
        body: { decision },
      })
      setCompanyNotes((prev) => ({
        ...prev,
        [companyId]: { busy: false, note: `${data.company?.company_name ?? 'Company'} ${decision}.` },
      }))
      await Promise.all([loadPendingCompanies(), loadDashboard()])
    } catch (err) {
      setCompanyNotes((prev) => ({
        ...prev,
        [companyId]: { busy: false, note: '', error: err.message },
      }))
    }
  }

  const submitInternship = async (event) => {
    event.preventDefault()
    setDrawerError('')
    setDrawerNote('')
    if (
      !internshipForm.studentId.trim() ||
      !internshipForm.supervisorId.trim() ||
      !internshipForm.companyName.trim() ||
      !internshipForm.startDate ||
      !internshipForm.endDate
    ) {
      setDrawerError('Student ID, supervisor ID, company name and both dates are required.')
      return
    }
    if (String(internshipForm.startDate) >= String(internshipForm.endDate)) {
      setDrawerError('Start date must be before end date.')
      return
    }
    setDrawerBusy(true)
    try {
      const data = await api('/coordinator/internships', {
        method: 'POST',
        body: {
          studentId: Number(internshipForm.studentId),
          supervisorId: Number(internshipForm.supervisorId),
          companyName: internshipForm.companyName.trim(),
          startDate: internshipForm.startDate,
          endDate: internshipForm.endDate,
        },
      })
      setDrawerNote(data?.message || 'Self-found internship registered.')
      setInternshipForm({ studentId: '', supervisorId: '', companyName: '', startDate: '', endDate: '' })
      await loadDashboard()
    } catch (err) {
      setDrawerError(err.status === 404 ? err.message : err.message)
      setDrawerNote('')
      if (err.errors?.length) setDrawerError(`${err.message} (${err.errors.join(' ')})`)
    } finally {
      setDrawerBusy(false)
    }
  }

  const submitUser = async (event) => {
    event.preventDefault()
    setDrawerError('')
    setDrawerNote('')
    if (!userForm.fullName.trim() || !userForm.email.trim() || userForm.password.length < 6) {
      setDrawerError('Full name, email and a password of at least 6 characters are required.')
      return
    }
    if (userForm.accountType === 'student') {
      if (!userForm.universityId.trim() || !userForm.department) {
        setDrawerError('University ID and department are required for students.')
        return
      }
    } else if (!userForm.position.trim() || (!userForm.companyId.trim() && !userForm.companyName.trim())) {
      setDrawerError('Supervisors need a position and a company ID or company name.')
      return
    }

    const shared = {
      accountType: userForm.accountType,
      fullName: userForm.fullName.trim(),
      email: userForm.email.trim(),
      password: userForm.password,
    }
    const body =
      userForm.accountType === 'student'
        ? {
            ...shared,
            universityId: userForm.universityId.trim(),
            department: userForm.department,
            section: userForm.section,
            ...(userForm.year ? { year: Number(userForm.year) } : {}),
          }
        : {
            ...shared,
            position: userForm.position.trim(),
            ...(userForm.companyId.trim() ? { companyId: Number(userForm.companyId) } : {}),
            ...(userForm.companyName.trim() ? { companyName: userForm.companyName.trim() } : {}),
            ...(userForm.department ? { department: userForm.department } : {}),
          }

    setDrawerBusy(true)
    try {
      const data = await api('/coordinator/users', { method: 'POST', body })
      setDrawerNote(data?.message || 'User registered.')
      setUserForm({
        accountType: userForm.accountType,
        fullName: '',
        email: '',
        password: '',
        universityId: '',
        department: '',
        section: 'regular',
        year: '',
        position: '',
        companyId: '',
        companyName: '',
      })
    } catch (err) {
      setDrawerError(err.message)
      if (err.errors?.length) setDrawerError(`${err.message} (${err.errors.join(' ')})`)
    } finally {
      setDrawerBusy(false)
    }
  }

  const interns = data?.interns || []
  const summary = data?.summary

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Intern monitoring</CardTitle>
          <CardDescription>
            Filters rerun the dashboard query; overdue rows are computed server-side, never stored.
          </CardDescription>
          <form
            className="grid gap-2 pt-1 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault()
              loadDashboard()
            }}
          >
            <div className="flex flex-col gap-1">
              <Label className="text-xs" htmlFor="filter-section">Section</Label>
              <select
                id="filter-section"
                className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                value={filters.section}
                onChange={(e) => setFilters((f) => ({ ...f, section: e.target.value }))}
              >
                <option value="">All sections</option>
                <option value="regular">Regular</option>
                <option value="extension">Extension</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs" htmlFor="filter-company">Company contains</Label>
              <Input
                id="filter-company"
                value={filters.company}
                onChange={(e) => setFilters((f) => ({ ...f, company: e.target.value }))}
                placeholder="e.g. Acme"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs" htmlFor="filter-status">Status</Label>
              <select
                id="filter-status"
                className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="">All statuses</option>
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" variant="outline">
                Apply filters
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setFilters({ section: '', company: '', status: '' })}
              >
                Reset
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          {interns.length === 0 && (
            <p className="text-sm text-muted-foreground">No internships match the current filters.</p>
          )}
          {interns.map((intern) => (
            <div
              key={intern.id}
              className="flex flex-col gap-3 rounded-lg border border-hairline p-3 xl:flex-row xl:items-center xl:justify-between"
            >
              <div className="min-w-0 xl:w-72">
                <p className="truncate text-sm font-medium">{intern.student?.fullName}</p>
                <p className="numerals-tabular text-xs text-muted-foreground">
                  {intern.student?.universityId}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={intern.student?.section} />
                  <StatusBadge status={intern.status} />
                  {intern.isOverdue && <StatusBadge status="overdue" />}
                </p>
              </div>
              <div className="min-w-0 xl:w-56">
                <p className="truncate text-sm">{intern.company?.name ?? '—'}</p>
                <p className="numerals-tabular text-xs text-muted-foreground">
                  Reports {intern.approvedReports}/4
                  {intern.evaluationSubmitted ? ' · evaluation in' : ''}
                </p>
              </div>
              <div className="flex-1">
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Approved hours</span>
                  <span className="numerals-tabular text-xs text-muted-foreground">
                    {intern.approvedHours}/{intern.totalTarget} h ({intern.progressPercent}%)
                  </span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-valuenow={intern.approvedHours}
                  aria-valuemin={0}
                  aria-valuemax={intern.totalTarget}
                >
                  <div
                    className="h-full rounded-full bg-navy"
                    style={{ width: `${Math.min(100, Math.max(0, intern.progressPercent))}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Total active interns" value={summary?.totalActiveInterns ?? '—'} />
        <KpiCard label="On track" value={summary?.onTrackCount ?? '—'} />
        <KpiCard label="Overdue (computed)" value={summary?.overdueCount ?? '—'} />
        <KpiCard label="Complete" value={summary?.completeCount ?? '—'} />
        <KpiCard label="Pending company approvals" value={summary?.pendingCompaniesCount ?? '—'} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <CircleCheck className="size-4" aria-hidden="true" />
            Pending company approvals
          </CardTitle>
          <CardDescription>
            Approving a company unlocks posting publication for it (BR-11).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {pendingCompanies.length === 0 && (
            <p className="text-sm text-muted-foreground">No companies awaiting approval.</p>
          )}
          {pendingCompanies.map((company) => {
            const note = companyNotes[company.company_id] || {}
            return (
              <div
                key={company.company_id}
                className="flex flex-col gap-2 rounded-lg border border-hairline p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{company.company_name}</p>
                  <p className="numerals-tabular text-xs text-muted-foreground">
                    {company.full_name} · {company.email}
                    {company.contact_person ? ` · ${company.contact_person}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={note.busy}
                    onClick={() => decideCompany(company.company_id, 'approved')}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={note.busy}
                    onClick={() => decideCompany(company.company_id, 'rejected')}
                  >
                    Reject
                  </Button>
                </div>
                {note.error && <p className="text-xs text-red-700">{note.error}</p>}
                {note.note && <p className="text-xs text-emerald-700">{note.note}</p>}
              </div>
            )
          })}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { setDrawer('internship'); setDrawerError(''); setDrawerNote('') }}>
          <Plus className="size-3.5" aria-hidden="true" />
          Register self-found internship
        </Button>
        <Button variant="outline" onClick={() => { setDrawer('user'); setDrawerError(''); setDrawerNote('') }}>
          <UserPlus className="size-3.5" aria-hidden="true" />
          Register user
        </Button>
      </div>

      {drawer === 'internship' && (
        <ModalDrawer
          title="Register self-found internship"
          description="Creates an internship without an application (UC-12); it starts active immediately."
          onClose={() => setDrawer(null)}
        >
          <form onSubmit={submitInternship} noValidate>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {drawerError && (
                <p className="text-sm text-red-700 sm:col-span-2">{drawerError}</p>
              )}
              {drawerNote && (
                <p className="text-sm text-emerald-700 sm:col-span-2">{drawerNote}</p>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sf-student">Student ID</Label>
                <Input
                  id="sf-student"
                  inputMode="numeric"
                  className="numerals-tabular"
                  value={internshipForm.studentId}
                  onChange={(e) => setInternshipForm((f) => ({ ...f, studentId: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sf-supervisor">Supervisor ID</Label>
                <Input
                  id="sf-supervisor"
                  inputMode="numeric"
                  className="numerals-tabular"
                  value={internshipForm.supervisorId}
                  onChange={(e) => setInternshipForm((f) => ({ ...f, supervisorId: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="sf-company">Company name</Label>
                <Input
                  id="sf-company"
                  value={internshipForm.companyName}
                  onChange={(e) => setInternshipForm((f) => ({ ...f, companyName: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sf-start">Start date</Label>
                <Input
                  id="sf-start"
                  type="date"
                  value={internshipForm.startDate}
                  onChange={(e) => setInternshipForm((f) => ({ ...f, startDate: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sf-end">End date</Label>
                <Input
                  id="sf-end"
                  type="date"
                  value={internshipForm.endDate}
                  onChange={(e) => setInternshipForm((f) => ({ ...f, endDate: e.target.value }))}
                  required
                />
              </div>
            </CardContent>
            <CardFooter className="mt-4 gap-2">
              <Button type="submit" disabled={drawerBusy}>
                {drawerBusy ? 'Saving…' : 'Register internship'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDrawer(null)}>
                Close
              </Button>
            </CardFooter>
          </form>
        </ModalDrawer>
      )}

      {drawer === 'user' && (
        <ModalDrawer
          title="Register user"
          description="Create a student or supervisor account on the user's behalf."
          onClose={() => setDrawer(null)}
        >
          <form onSubmit={submitUser} noValidate>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {drawerError && <p className="text-sm text-red-700 sm:col-span-2">{drawerError}</p>}
              {drawerNote && <p className="text-sm text-emerald-700 sm:col-span-2">{drawerNote}</p>}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="ru-type">Account type</Label>
                <select
                  id="ru-type"
                  className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                  value={userForm.accountType}
                  onChange={(e) => setUserForm((f) => ({ ...f, accountType: e.target.value }))}
                >
                  <option value="student">Student</option>
                  <option value="supervisor">Supervisor</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ru-name">Full name</Label>
                <Input
                  id="ru-name"
                  value={userForm.fullName}
                  onChange={(e) => setUserForm((f) => ({ ...f, fullName: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ru-email">Email</Label>
                <Input
                  id="ru-email"
                  type="email"
                  value={userForm.email}
                  onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="ru-password">Temporary password</Label>
                <Input
                  id="ru-password"
                  type="password"
                  minLength={6}
                  value={userForm.password}
                  onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                  required
                />
              </div>

              {userForm.accountType === 'student' ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-university">University ID</Label>
                    <Input
                      id="ru-university"
                      value={userForm.universityId}
                      onChange={(e) => setUserForm((f) => ({ ...f, universityId: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-department">Department</Label>
                    <select
                      id="ru-department"
                      className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                      value={userForm.department}
                      onChange={(e) => setUserForm((f) => ({ ...f, department: e.target.value }))}
                      required
                    >
                      <option value="">Select department</option>
                      {DEPARTMENTS.map((department) => (
                        <option key={department} value={department}>
                          {department}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-section">Section</Label>
                    <select
                      id="ru-section"
                      className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                      value={userForm.section}
                      onChange={(e) => setUserForm((f) => ({ ...f, section: e.target.value }))}
                    >
                      <option value="regular">Regular</option>
                      <option value="extension">Extension</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-year">Year (optional)</Label>
                    <Input
                      id="ru-year"
                      type="number"
                      min={1}
                      max={6}
                      className="numerals-tabular"
                      value={userForm.year}
                      onChange={(e) => setUserForm((f) => ({ ...f, year: e.target.value }))}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-position">Position</Label>
                    <Input
                      id="ru-position"
                      value={userForm.position}
                      onChange={(e) => setUserForm((f) => ({ ...f, position: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-sup-department">Department (optional)</Label>
                    <select
                      id="ru-sup-department"
                      className="h-8 rounded-lg border border-input bg-transparent px-2 py-1 text-sm"
                      value={userForm.department}
                      onChange={(e) => setUserForm((f) => ({ ...f, department: e.target.value }))}
                    >
                      <option value="">Not set</option>
                      {DEPARTMENTS.map((department) => (
                        <option key={department} value={department}>
                          {department}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-company-id">Company ID (optional)</Label>
                    <Input
                      id="ru-company-id"
                      inputMode="numeric"
                      className="numerals-tabular"
                      value={userForm.companyId}
                      onChange={(e) => setUserForm((f) => ({ ...f, companyId: e.target.value }))}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ru-company-name">Company name (if no ID)</Label>
                    <Input
                      id="ru-company-name"
                      value={userForm.companyName}
                      onChange={(e) => setUserForm((f) => ({ ...f, companyName: e.target.value }))}
                    />
                  </div>
                </>
              )}
            </CardContent>
            <CardFooter className="mt-4 gap-2">
              <Button type="submit" disabled={drawerBusy}>
                <UsersRound className="size-3.5" aria-hidden="true" />
                {drawerBusy ? 'Saving…' : 'Register user'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDrawer(null)}>
                Close
              </Button>
            </CardFooter>
          </form>
        </ModalDrawer>
      )}
    </div>
  )
}
