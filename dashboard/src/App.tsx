import { Navigate, Route, Routes } from 'react-router'
import DashboardLayout from './layouts/DashboardLayout'
import OverviewPage from './pages/OverviewPage'
import EventsPage from './pages/EventsPage'
import EventDetailPage from './pages/EventDetailPage'
import DeliveriesPage from './pages/DeliveriesPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'
import EndpointsPage from './pages/EndpointsPage'

function App() {
	return (
		<Routes>
			<Route element={<DashboardLayout />}>
				<Route index element={<Navigate to="/overview" replace />} />
				<Route path="overview" element={<OverviewPage />} />
				<Route path="events" element={<EventsPage />} />
				<Route path="events/:eventId" element={<EventDetailPage />} />
				<Route path="deliveries" element={<DeliveriesPage />} />
				<Route path="deliveries/:deliveryId" element={<DeliveryDetailPage />} />
				<Route path="endpoints" element={<EndpointsPage />} />
			</Route>
		</Routes>
	)
}

export default App
