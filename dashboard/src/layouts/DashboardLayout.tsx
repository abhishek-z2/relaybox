import { Outlet } from 'react-router'
import Sidebar from '../components/layout/Sidebar'
import Header from '../components/layout/Header'
import { useState, useEffect } from 'react'
import ApiKeyForm from '../components/auth/ApiKeyForm'
import { useQuery } from "@tanstack/react-query"
import { validateApiKey } from '../api/auth'
import { ApiError } from '../api/client'
import { Button } from '@/components/ui/button'
import { AlertCircle, Loader2 } from 'lucide-react'

function DashboardLayout() {
	const [apiKey, setApiKey] = useState(
		() => sessionStorage.getItem('relaybox_api_key') ?? ''
	)
	const [authError, setAuthError] = useState('')

	const {
		isPending,
		isError,
		error,
		refetch,
	} = useQuery({
		queryKey: ['auth', 'validate'],
		queryFn: validateApiKey,
		enabled: Boolean(apiKey),
		retry: false
	})

	useEffect(() => {
		if (error instanceof ApiError && error.status === 401) {
			sessionStorage.removeItem('relaybox_api_key')
			setApiKey('')
			setAuthError('Invalid API key. Please check your credentials and try again.')
		}
	}, [error])

	function handleKeySubmit(key: string) {
		sessionStorage.setItem('relaybox_api_key', key)
		setApiKey(key)
		setAuthError('')
	}
	if (!apiKey) {
		return (
			<ApiKeyForm onSubmit={handleKeySubmit} error={authError} />
		)
	}
	if (isPending) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-background text-foreground">
				<div className="flex items-center gap-3 rounded-lg border border-border bg-surface-low px-5 py-4">
					<Loader2 className="size-4 animate-spin text-primary" />
					<p className="text-[13px] text-muted-foreground">Validating API key...</p>
				</div>
			</div>
		)
	}

	if (isError) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
				<div className="w-full max-w-md rounded-lg border border-border bg-surface-low p-6">
					<div className="flex items-start gap-3">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<h1 className="text-[15px] font-semibold">Could not validate API key</h1>
							<p className="mt-1 text-[13px] leading-5 text-muted-foreground">{error.message}</p>
						</div>
					</div>
					<div className="mt-5 flex gap-2">
						<Button onClick={() => void refetch()}>Try again</Button>
						<Button
							variant="outline"
							onClick={() => {
								sessionStorage.removeItem('relaybox_api_key')
								setApiKey('')
								setAuthError('')
							}}
						>
							Use different key
						</Button>
					</div>
				</div>
			</div>
		)
	}
	return (
		<div className="flex min-h-screen bg-background text-foreground">
			<Sidebar />

			<div className="flex min-w-0 flex-1 flex-col">
				<Header />

				<main className="flex-1 overflow-auto bg-surface p-6">
					<div className="mx-auto max-w-7xl">
						<Outlet />
					</div>
				</main>
			</div>
		</div>
	)
}

export default DashboardLayout
