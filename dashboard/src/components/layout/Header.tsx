

function Header() {
	return (
		<header className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-6">
			<div>
				<p className="text-sm font-medium text-gray-900">
					Dashboard
				</p>
			</div>

			<div className="flex items-center gap-2">
				<span className="h-2 w-2 rounded-full bg-green-500" />
				<span className="text-sm text-gray-600">
					Connected
				</span>
			</div>
		</header>
	)
}

export default Header
