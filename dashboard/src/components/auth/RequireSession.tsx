import { Loader2 } from 'lucide-react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { authClient } from '@/lib/auth-client'

export function RequireSession() {
	const { data: session, isPending } = authClient.useSession()
	const location = useLocation()

	if (isPending) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-background text-foreground">
				<div className="flex items-center gap-3 rounded-lg border border-border bg-surface-low px-5 py-4">
					<Loader2 className="size-4 animate-spin text-primary" />
					<p className="text-[13px] text-muted-foreground">Checking session...</p>
				</div>
			</div>
		)
	}

	if (!session?.user) {
		return <Navigate to="/sign-in" state={{ from: location.pathname + location.search }} replace />
	}

	return <Outlet />
}
