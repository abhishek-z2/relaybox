import { Navigate, Route, Routes } from 'react-router'
import DashboardLayout from './layouts/DashboardLayout'
import { RequireSession } from './components/auth/RequireSession'
import { RedirectIfAuthenticated } from './components/auth/RedirectIfAuthenticated'
import { WorkspaceProvider } from './components/workspace/WorkspaceProvider'
import SignInPage from './pages/SignInPage'
import SignUpPage from './pages/SignUpPage'
import CreateWorkspacePage from './pages/CreateWorkspacePage'
import OverviewPage from './pages/OverviewPage'
import EventsPage from './pages/EventsPage'
import EventDetailPage from './pages/EventDetailPage'
import DeliveriesPage from './pages/DeliveriesPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'
import EndpointsPage from './pages/EndpointsPage'
import SettingsPage from './pages/SettingsPage'

function App() {
	return (
		<Routes>
			<Route element={<RedirectIfAuthenticated />}>
				<Route path="/sign-in" element={<SignInPage />} />
				<Route path="/sign-up" element={<SignUpPage />} />
			</Route>

			<Route element={<RequireSession />}>
				<Route
					path="/workspaces/new"
					element={
						<WorkspaceProvider>
							<CreateWorkspacePage />
						</WorkspaceProvider>
					}
				/>
				<Route element={<DashboardLayout />}>
					<Route index element={<Navigate to="/overview" replace />} />
					<Route path="overview" element={<OverviewPage />} />
					<Route path="events" element={<EventsPage />} />
					<Route path="events/:eventId" element={<EventDetailPage />} />
					<Route path="deliveries" element={<DeliveriesPage />} />
					<Route path="deliveries/:deliveryId" element={<DeliveryDetailPage />} />
					<Route path="endpoints" element={<EndpointsPage />} />
					<Route path="settings" element={<SettingsPage />} />
				</Route>
			</Route>

			<Route path="*" element={<Navigate to="/" replace />} />
		</Routes>
	)
}

export default App
