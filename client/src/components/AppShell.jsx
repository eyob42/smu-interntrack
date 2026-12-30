import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList, FilePlus2, LayoutDashboard, LogOut, Menu, School, Search, UserRound, X } from 'lucide-react'
import { Button } from './ui/button'
import { useAuth, roleHomeRoute } from '../context/AuthContext'
import StatusBadge from './StatusBadge'

const ROLE_LABELS = {
  student: 'Student',
  company: 'Company',
  supervisor: 'Supervisor',
  coordinator: 'Coordinator',
}

// Real routes ship in Frontend 2/3; until then role nav shows the live home
// link plus muted placeholders so the layout is final from day one.
const NAV_BY_ROLE = {
  student: {
    links: [
      { to: '/student', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/student/internships', label: 'Find internships', icon: Search },
      { to: '/student/reports/new', label: 'Submit report', icon: FilePlus2 },
    ],
    soon: ['Progress & hour targets', 'Evaluation status'],
  },
  company: {
    links: [{ to: '/company', label: 'Company portal', icon: LayoutDashboard }],
    soon: ['Posting analytics'],
  },
  supervisor: {
    links: [{ to: '/supervisor', label: 'Home', icon: LayoutDashboard }],
    soon: ['Assigned interns', 'Report review', '23-area appraisal'],
  },
  coordinator: {
    links: [{ to: '/coordinator', label: 'Home', icon: LayoutDashboard }],
    soon: ['Dashboard', 'Company approvals', 'Users', 'Internships'],
  },
}

function BrandMark() {
  return (
    <Link to="/" className="flex items-center gap-2 px-4 text-sidebar-foreground">
      <School className="size-6 text-sidebar-primary" aria-hidden="true" />
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-wide">SMU InternTrack</span>
        <span className="block text-[0.68rem] text-sidebar-foreground/70">
          Internship management
        </span>
      </span>
    </Link>
  )
}

function SidebarNav({ role, onNavigate }) {
  const config = NAV_BY_ROLE[role] || { links: [], soon: [] }
  return (
    <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-2 py-4" aria-label="Portal navigation">
      <ul className="flex flex-col gap-1">
        {config.links.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link
              to={to}
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/90 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div>
        <p className="px-3 pb-2 text-[0.68rem] font-medium uppercase tracking-wider text-sidebar-foreground/50">
          Coming next
        </p>
        <ul className="flex flex-col gap-1">
          {config.soon.map((label) => (
            <li
              key={label}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/40"
              title="Available in a later frontend slice"
            >
              <ClipboardList className="size-4" aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}

function SidebarFooter({ user, onLogout }) {
  return (
    <div className="border-t border-sidebar-border px-4 py-4 text-sidebar-foreground">
      <div className="flex items-center gap-2 pb-3">
        <UserRound className="size-5 text-sidebar-primary" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{user?.fullName || user?.email || 'Signed in'}</span>
          <span className="block text-[0.7rem] uppercase tracking-wide text-sidebar-foreground/60">
            {ROLE_LABELS[user?.role] || 'User'}
          </span>
        </span>
      </div>
      <Button variant="outline" size="sm" className="w-full" onClick={onLogout}>
        <LogOut className="size-3.5" aria-hidden="true" />
        Log out
      </Button>
    </div>
  )
}

// Shared responsive portal layout: deep navy sidebar on md+, collapsible
// drawer under md (usable down to 360px viewports).
export default function AppShell({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [drawerOpen])

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const sidebarColumn = (
    <div className="flex h-full w-full max-w-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between border-b border-sidebar-border py-3 md:py-4">
        <BrandMark />
        <button
          type="button"
          className="mr-3 rounded-md p-1 text-sidebar-foreground/80 hover:bg-sidebar-accent md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <SidebarNav role={user?.role} onNavigate={() => setDrawerOpen(false)} />
      <SidebarFooter user={user} onLogout={handleLogout} />
    </div>
  )

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen border-r border-sidebar-border md:block">
        {sidebarColumn}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div
            className="absolute inset-0 bg-foreground/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 w-[13.5rem] max-w-[85vw] border-r border-sidebar-border shadow-xl">
            {sidebarColumn}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-hairline bg-card px-3 py-2.5 md:px-6 md:py-3">
          <button
            type="button"
            className="rounded-md p-1.5 text-foreground hover:bg-muted md:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {ROLE_LABELS[user?.role] || 'SMU InternTrack'} portal
          </p>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Home: <span className="numerals-tabular">{roleHomeRoute(user)}</span>
          </span>
        </header>
        <main className="min-w-0 flex-1 px-3 py-4 md:px-6 md:py-6">{children}</main>
      </div>
    </div>
  )
}

export { StatusBadge }
