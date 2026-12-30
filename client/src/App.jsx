import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppShell from './components/AppShell'
import { useAuth, roleHomeRoute } from './context/AuthContext'
import CompanyPortalPage from './pages/company/CompanyPortalPage'
import CoordinatorHomePage from './pages/CoordinatorHomePage'
import StudentDashboard from './pages/student/StudentDashboard'
import BiWeeklyReportForm from './pages/student/BiWeeklyReportForm'
import FindInternshipsPage from './pages/student/FindInternshipsPage'
import SupervisorHomePage from './pages/SupervisorHomePage'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'

function FullScreenMessage({ children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  )
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <FullScreenMessage>Restoring your session…</FullScreenMessage>
  if (user) return <Navigate to={roleHomeRoute(user)} replace />
  return children
}

function RoleRoute({ role, children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenMessage>Restoring your session…</FullScreenMessage>
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (user.role !== role) return <Navigate to={roleHomeRoute(user)} replace />
  return <AppShell>{children}</AppShell>
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/student"
        element={
          <RoleRoute role="student">
            <StudentDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/student/internships"
        element={
          <RoleRoute role="student">
            <FindInternshipsPage />
          </RoleRoute>
        }
      />
      <Route
        path="/student/reports/new"
        element={
          <RoleRoute role="student">
            <BiWeeklyReportForm />
          </RoleRoute>
        }
      />
      <Route
        path="/student/reports/:reportId/edit"
        element={
          <RoleRoute role="student">
            <BiWeeklyReportForm />
          </RoleRoute>
        }
      />
      <Route
        path="/company"
        element={
          <RoleRoute role="company">
            <CompanyPortalPage />
          </RoleRoute>
        }
      />
      <Route
        path="/supervisor"
        element={
          <RoleRoute role="supervisor">
            <SupervisorHomePage />
          </RoleRoute>
        }
      />
      <Route
        path="/coordinator"
        element={
          <RoleRoute role="coordinator">
            <CoordinatorHomePage />
          </RoleRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <FullScreenMessage>Restoring your session…</FullScreenMessage>
  return <Navigate to={user ? roleHomeRoute(user) : '/login'} replace />
}
