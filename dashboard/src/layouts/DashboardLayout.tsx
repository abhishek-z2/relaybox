import { Outlet } from 'react-router'
import Sidebar from '../components/layout/Sidebar'
import Header from '../components/layout/Header'

function DashboardLayout() {
	return (
		<div className="flex min-h-screen">
			<Sidebar />

			<div className="flex min-w-0 flex-1 flex-col">
				<Header />

				<main className="flex-1 p-6">
					<Outlet />
				</main>
			</div>
		</div>
	)
}

export default DashboardLayout
