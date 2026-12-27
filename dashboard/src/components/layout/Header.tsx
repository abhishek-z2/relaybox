import { Moon, Sun } from 'lucide-react'
import { useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/components/theme/theme-provider'

function Header() {
	const { theme, toggleTheme } = useTheme()
	const location = useLocation()

	const section = location.pathname.startsWith('/overview')
		? 'Overview'
		: location.pathname.startsWith('/events')
			? 'Events'
			: location.pathname.startsWith('/deliveries')
				? 'Deliveries'
				: location.pathname.startsWith('/endpoints')
					? 'Endpoints'
					: 'Dashboard'

	return (
		<header className="flex h-14 items-center justify-between border-b border-border bg-surface px-6">
			<div className="flex items-center gap-2 text-[13px]">
				<span className="text-muted-foreground">Workspace</span>
				<span className="text-muted-foreground/60">/</span>
				<span className="font-medium text-foreground">{section}</span>
			</div>

			<div className="flex items-center gap-3">
				<div className="hidden items-center gap-2 rounded-md border border-border bg-surface-low px-3 py-1.5 sm:flex">
					<span className="size-1.5 rounded-full bg-status-succeeded" />
					<span className="font-mono text-[11px] text-muted-foreground">Connected</span>
				</div>

				<Button
					variant="outline"
					size="icon"
					onClick={toggleTheme}
					aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
					title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
					className="bg-surface-low"
				>
					{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
				</Button>
			</div>
		</header>
	)
}

export default Header
