import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { useAdminAreaAccess, useMyPermissions } from './hooks/usePermissions'
import { ToastProvider } from './components/ToastStack'
import { Layout } from './components/Layout'
import { RequireAuth } from './components/RequireAuth'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { TaskDetailPage } from './pages/TaskDetailPage'
import { InsightsPage } from './pages/InsightsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { PeoplePage } from './pages/PeoplePage'
import { AddPersonPage } from './pages/AddPersonPage'
import { AccountPage } from './pages/AccountPage'
import { AccessPage } from './pages/AccessPage'
import { PlanImportPage } from './pages/PlanImportPage'
import { ImportPlanPage } from './pages/ImportPlanPage'
import { ProductionPage } from './production/ProductionPage'
import { WarehousePage } from './pages/WarehousePage'
import { StagesPage } from './pages/StagesPage'
import { TrimsPage } from './pages/TrimsPage'
import { PackingPage } from './pages/PackingPage'
import { AgeingPage } from './pages/AgeingPage'
import { ReportsPage } from './pages/ReportsPage'
import { PoTrackerPage } from './pages/PoTrackerPage'
import { TasksPage } from './pages/TasksPage'
import { RevokeTasksPage } from './pages/RevokeTasksPage'
import { AdminLayout } from './pages/admin/AdminLayout'
import { OverviewPage } from './pages/admin/OverviewPage'
import { UsersPage } from './pages/admin/UsersPage'
import { DepartmentsPage } from './pages/admin/DepartmentsPage'
import { CalendarPage } from './pages/admin/CalendarPage'
import { EscalationPage } from './pages/admin/EscalationPage'
import { ActivityPage } from './pages/admin/ActivityPage'
import { ArchivePage } from './pages/admin/ArchivePage'
import { LogsPage } from './pages/admin/LogsPage'
import { RightsPage } from './pages/admin/RightsPage'

const queryClient = new QueryClient()

function AdminGate() {
  const { session } = useAuth()
  const { canEnterAdmin, isLoading } = useAdminAreaAccess()
  if (!session) return <Navigate to="/login" replace />
  if (isLoading) return null
  if (!canEnterAdmin) return <Navigate to="/" replace />
  return <AdminLayout />
}

function AdminHome() {
  const { has, isLoading } = useMyPermissions()
  if (isLoading) return null
  return has('admin.access') ? <OverviewPage /> : <Navigate to="/admin/users" replace />
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/tasks/:id" element={<TaskDetailPage />} />
                <Route path="/insights" element={<InsightsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/people" element={<PeoplePage />} />
                <Route path="/people/add" element={<AddPersonPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/access" element={<AccessPage />} />
                <Route path="/import" element={<PlanImportPage />} />
                <Route path="/import-plan" element={<ImportPlanPage />} />
                <Route path="/production" element={<ProductionPage />} />
                <Route path="/warehouse" element={<WarehousePage />} />
                <Route path="/stages" element={<StagesPage />} />
                <Route path="/trims" element={<TrimsPage />} />
                <Route path="/packing" element={<PackingPage />} />
                <Route path="/ageing" element={<AgeingPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/po-tracker" element={<PoTrackerPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/revoke" element={<RevokeTasksPage />} />
                <Route path="/admin" element={<AdminGate />}>
                  <Route index element={<AdminHome />} />
                  <Route path="users" element={<UsersPage />} />
                  <Route path="departments" element={<DepartmentsPage />} />
                  <Route path="calendar" element={<CalendarPage />} />
                  <Route path="escalation" element={<EscalationPage />} />
                  <Route path="activity" element={<ActivityPage />} />
                  <Route path="logs" element={<LogsPage />} />
                  <Route path="rights" element={<RightsPage />} />
                  <Route path="archive" element={<ArchivePage />} />
                </Route>
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
