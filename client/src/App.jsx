import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppShell from './components/AppShell'
import { useAuth, roleHomeRoute } from './context/AuthContext'

// Portal pages are code-split so Vite emits per-route chunks instead of one
// oversized bundle (lucide icons pulled the single chunk well past 500 kB).
const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'))
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard'))
const FindInternshipsPage = lazy(() => import('./pages/student/FindInternshipsPage'))
const BiWeeklyReportForm = lazy(() => import('./pages/student/BiWeeklyReportForm'))
const CompanyPortalPage = lazy(() => import('./pages/company/CompanyPortalPage'))
const SupervisorDashboard = lazy(() => import('./pages/supervisor/SupervisorDashboard'))
const AppraisalFormPage = lazy(() => import('./pages/supervisor/AppraisalFormPage'))
const CoordinatorDashboard = lazy(() => import('./pages/coordinator/CoordinatorDashboard'))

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
    <Suspense fallback={<FullScreenMessage>Loading page…</FullScreenMessage>}>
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
              <SupervisorDashboard />
            </RoleRoute>
          }
        />
        <Route
          path="/supervisor/evaluations/:internshipId"
          element={
            <RoleRoute role="supervisor">
              <AppraisalFormPage />
            </RoleRoute>
          }
        />
        <Route
          path="/coordinator"
          element={
            <RoleRoute role="coordinator">
              <CoordinatorDashboard />
            </RoleRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <FullScreenMessage>Restoring your session…</FullScreenMessage>
  return <Navigate to={user ? roleHomeRoute(user) : '/login'} replace />
}
