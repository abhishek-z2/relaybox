import { NavLink } from 'react-router'

function Sidebar() {
	return (
		<aside className="flex w-64 flex-col border-r border-gray-200 bg-white">
			<div className="border-b border-gray-200 px-6 py-5">
				<h1 className="text-xl font-bold tracking-tight text-gray-900">
					Relaybox
				</h1>
				<p className="mt-1 text-xs text-gray-500">
					Webhook delivery platform
				</p>
			</div>

			<nav className="flex-1 px-3 py-4">
				<NavLink
					to="/events"
					className={({ isActive }) =>
						`flex items-center rounded-md px-3 py-2 text-sm font-medium ${isActive
							? 'bg-gray-100 text-gray-900'
							: 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
						}`
					}
				>
					Events
				</NavLink>
			</nav>
		</aside>
	)
}

export default Sidebar
