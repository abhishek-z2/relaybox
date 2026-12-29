import { NavLink } from 'react-router'
import { Activity, Boxes, Inbox, Send, Settings, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { authClient } from '@/lib/auth-client'
import { useWorkspace } from '../../context/workspace-context'

const monitoring = [
	{ label: 'Overview', icon: Activity, to: '/overview', disabled: false },
	{ label: 'Events', icon: Inbox, to: '/events', disabled: false },
	{ label: 'Deliveries', icon: Send, to: '/deliveries', disabled: false },
	{ label: 'Endpoints', icon: Boxes, to: '/endpoints', disabled: false },
]

function Sidebar() {
	const { activeWorkspace } = useWorkspace()
	const { data: session } = authClient.useSession()

	return (
		<aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-border bg-surface-low">
			<div className="flex h-14 items-center gap-3 border-b border-border px-5">
				<div className="flex size-7 items-center justify-center rounded-md bg-primary-container text-primary">
					<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
						<path d="M4 7h11l3 5-3 5H4l3-5-3-5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
						<path d="M9 7l3 5-3 5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
					</svg>
				</div>
				<div className="min-w-0">
					<p className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">relaybox</p>
					<p className="text-[11px] text-muted-foreground">Webhook infrastructure</p>
				</div>
			</div>

			<div className="flex-1 overflow-hidden px-3 py-4">
				<div className="mb-5">
					<p className="px-2 pb-2 text-[11px] font-medium tracking-[0.06em] text-muted-foreground/80 uppercase">Workspace</p>
					<div className="space-y-0.5">
						<div className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-foreground">
							<span className="size-1.5 rounded-full bg-status-succeeded" />
							<span className="truncate">{activeWorkspace?.name ?? 'No workspace'}</span>
						</div>
					</div>
				</div>

				<div className="mb-5">
					<p className="px-2 pb-2 text-[11px] font-medium tracking-[0.06em] text-muted-foreground/80 uppercase">Monitoring</p>
					<nav className="space-y-0.5">
						{monitoring.map((item) => {
							const Icon = item.icon
							if (item.disabled || !item.to) {
								return (
									<div
										key={item.label}
										className="flex items-center gap-2.5 rounded-md px-2 py-2 text-[13px] text-muted-foreground/60"
										aria-disabled="true"
									>
										<Icon className="size-4" />
										<span className="flex-1">{item.label}</span>
									</div>
								)
							}
							return (
								<NavLink
									key={item.label}
									to={item.to}
									className={({ isActive }) =>
										cn(
											'flex items-center gap-2.5 rounded-md px-2 py-2 text-[13px] transition-colors duration-100',
											isActive
												? 'bg-surface-high text-foreground'
												: 'text-muted-foreground hover:bg-surface-high/70 hover:text-foreground'
										)
									}
								>
									{({ isActive }) => (
										<>
											<span className={cn('flex size-4 items-center justify-center', isActive && 'text-primary')}>
												<Icon className="size-4" />
											</span>
											<span className="flex-1">{item.label}</span>
											{isActive ? <span className="size-1 rounded-full bg-primary" /> : null}
										</>
									)}
								</NavLink>
							)
						})}
					</nav>
				</div>

				<div>
					<p className="px-2 pb-2 text-[11px] font-medium tracking-[0.06em] text-muted-foreground/80 uppercase">Configuration</p>
					<NavLink
						to="/settings"
						className={({ isActive }) =>
							cn(
								'flex items-center gap-2.5 rounded-md px-2 py-2 text-[13px] transition-colors duration-100',
								isActive
									? 'bg-surface-high text-foreground'
									: 'text-muted-foreground hover:bg-surface-high/70 hover:text-foreground'
							)
						}
					>
						{({ isActive }) => (
							<>
								<span className={cn('flex size-4 items-center justify-center', isActive && 'text-primary')}>
									<Settings className="size-4" />
								</span>
								<span className="flex-1">Settings</span>
								{isActive ? <span className="size-1 rounded-full bg-primary" /> : null}
							</>
						)}
					</NavLink>
				</div>
			</div>

			<div className="border-t border-border px-4 py-3">
				<div className="flex items-center gap-2 rounded-md border border-border bg-surface-container px-3 py-2">
					<UserRound className="size-3.5 text-muted-foreground" />
					<span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">
						{session?.user?.email ?? 'Signed in'}
					</span>
					<span className="size-1.5 rounded-full bg-status-succeeded" />
				</div>
			</div>
		</aside>
	)
}

export default Sidebar
