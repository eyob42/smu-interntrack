import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, GraduationCap, UserRoundPlus } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select'
import { useAuth, roleHomeRoute } from '../../context/AuthContext'

const DEPARTMENTS = [
  'Accounting',
  'Marketing Management',
  'Management',
  'Informatics',
  'THM',
  'Economics',
]

const SECTIONS = [
  { value: 'regular', label: 'Regular (8 hours/day)' },
  { value: 'extension', label: 'Extension (4 hours/day)' },
]

const YEAR_ITEMS = [
  { value: '', label: 'Prefer not to say' },
  { value: '1', label: 'Year 1' },
  { value: '2', label: 'Year 2' },
  { value: '3', label: 'Year 3' },
  { value: '4', label: 'Year 4' },
  { value: '5', label: 'Year 5' },
  { value: '6', label: 'Year 6' },
]

const DEPARTMENT_ITEMS = DEPARTMENTS.map((d) => ({ value: d, label: d }))

function FieldSelect({ id, label, items, value, onChange, placeholder }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value} onValueChange={(next) => onChange(next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value || 'none'} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()

  const [accountType, setAccountType] = useState('student')
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    universityId: '',
    department: '',
    section: 'regular',
    yearOfStudy: '',
    companyName: '',
    address: '',
    description: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(null)

  const setField = (key) => (value) =>
    setForm((prev) => ({
      ...prev,
      [key]: typeof value === 'object' && value?.target ? value.target.value : value,
    }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (!form.fullName.trim()) return setError('Full name is required.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return setError('A valid email address is required.')
    }
    if (form.password.length < 8) {
      return setError('Password must be at least 8 characters.')
    }
    if (accountType === 'student') {
      if (!form.universityId.trim()) return setError('University ID is required.')
      if (!form.department) return setError('Select your department.')
      if (!form.section) return setError('Select your internship section.')
    } else if (!form.companyName.trim()) {
      return setError('Company name is required.')
    }

    setBusy(true)
    try {
      const payload =
        accountType === 'student'
          ? {
              accountType: 'student',
              fullName: form.fullName.trim(),
              email: form.email.trim(),
              password: form.password,
              universityId: form.universityId.trim(),
              department: form.department,
              section: form.section,
              ...(form.yearOfStudy ? { yearOfStudy: Number(form.yearOfStudy) } : {}),
            }
          : {
              accountType: 'company',
              fullName: form.fullName.trim(),
              email: form.email.trim(),
              password: form.password,
              companyName: form.companyName.trim(),
              ...(form.address.trim() ? { address: form.address.trim() } : {}),
              ...(form.description.trim() ? { description: form.description.trim() } : {}),
            }
      // accountType is the only role signal sent — never a client role field.
      const data = await register(payload)
      setSuccess({
        pending: accountType === 'company',
        home: roleHomeRoute({ role: accountType }),
        message: data?.message || 'Registration successful.',
      })
    } catch (err) {
      setError(err.status === 409 ? err.message : err.message || 'Registration failed.')
    } finally {
      setBusy(false)
    }
  }

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-3 py-8">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-lg">Account created</CardTitle>
            <CardDescription>{success.message}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {success.pending && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Your company account stays <strong>pending</strong> until a coordinator approves
                it. You can sign in now, but company features unlock after approval.
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              {success.pending
                ? 'Approval status: '
                : 'Your internship portal home will be '}
              {success.pending && <Badge variant="outline">pending</Badge>}
            </p>
          </CardContent>
          <CardFooter>
            <Button onClick={() => navigate(success.home, { replace: true })}>
              Continue to portal
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-3 py-8">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-lg">Create your SMU InternTrack account</CardTitle>
          <CardDescription>
            Students register directly. Companies register and wait for coordinator approval.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="flex flex-col gap-4">
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 rounded-lg border border-hairline bg-muted/40 p-1">
              <Button
                type="button"
                variant={accountType === 'student' ? 'default' : 'ghost'}
                onClick={() => setAccountType('student')}
                aria-pressed={accountType === 'student'}
              >
                <GraduationCap className="size-3.5" aria-hidden="true" />
                Student
              </Button>
              <Button
                type="button"
                variant={accountType === 'company' ? 'default' : 'ghost'}
                onClick={() => setAccountType('company')}
                aria-pressed={accountType === 'company'}
              >
                <Building2 className="size-3.5" aria-hidden="true" />
                Company
              </Button>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reg-name">Full name</Label>
              <Input
                id="reg-name"
                value={form.fullName}
                onChange={(e) => setField('fullName')(e.target.value)}
                placeholder="Full name"
                autoComplete="name"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reg-email">Email</Label>
              <Input
                id="reg-email"
                type="email"
                value={form.email}
                onChange={(e) => setField('email')(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reg-password">Password</Label>
              <Input
                id="reg-password"
                type="password"
                value={form.password}
                onChange={(e) => setField('password')(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                required
                minLength={8}
              />
            </div>

            {accountType === 'student' ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="reg-university-id">University ID</Label>
                  <Input
                    id="reg-university-id"
                    value={form.universityId}
                    onChange={(e) => setField('universityId')(e.target.value)}
                    placeholder="e.g. SM/1234/06"
                    required
                  />
                </div>
                <FieldSelect
                  id="reg-department"
                  label="Department"
                  items={DEPARTMENT_ITEMS}
                  value={form.department}
                  onChange={setField('department')}
                  placeholder="Select department"
                />
                <FieldSelect
                  id="reg-section"
                  label="Internship section"
                  items={SECTIONS.map((s) => ({ ...s, label: s.label }))}
                  value={form.section}
                  onChange={setField('section')}
                  placeholder="Select section"
                />
                <FieldSelect
                  id="reg-year"
                  label="Year of study (optional)"
                  items={YEAR_ITEMS}
                  value={form.yearOfStudy}
                  onChange={setField('yearOfStudy')}
                  placeholder="Select year"
                />
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="reg-company">Company name</Label>
                  <Input
                    id="reg-company"
                    value={form.companyName}
                    onChange={(e) => setField('companyName')(e.target.value)}
                    placeholder="Company name"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="reg-address">Address (optional)</Label>
                  <Input
                    id="reg-address"
                    value={form.address}
                    onChange={(e) => setField('address')(e.target.value)}
                    placeholder="Company address"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="reg-description">Description (optional)</Label>
                  <Input
                    id="reg-description"
                    value={form.description}
                    onChange={(e) => setField('description')(e.target.value)}
                    placeholder="What the company does"
                  />
                </div>
              </>
            )}
          </CardContent>
          <CardFooter className="mt-4 justify-between gap-2">
            <Button type="submit" disabled={busy}>
              <UserRoundPlus className="size-3.5" aria-hidden="true" />
              {busy ? 'Creating account…' : 'Create account'}
            </Button>
            <Link
              to="/login"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Already have an account?
            </Link>
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
