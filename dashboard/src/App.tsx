import { Navigate, Route, Routes } from 'react-router'
import DashboardLayout from './layouts/DashboardLayout'
import EventsPage from './pages/EventsPage'
import EventDetailPage from './pages/EventDetailPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'

function App() {
	return (
		<Routes>
			<Route element={<DashboardLayout />}>
				<Route index element={<Navigate to="/events" replace />} />
				<Route path="events" element={<EventsPage />} />
				<Route path="events/:eventId" element={<EventDetailPage />} />
				<Route path="deliveries/:deliveryId" element={<DeliveryDetailPage />} />
			</Route>
		</Routes>
	)
}

export default App
