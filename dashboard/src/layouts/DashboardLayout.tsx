import { Outlet } from 'react-router'
import Sidebar from '../components/layout/Sidebar'
import Header from '../components/layout/Header'
import { useState, useEffect } from 'react'
import ApiKeyForm from '../components/auth/ApiKeyForm'
import { useQuery } from "@tanstack/react-query"
import { validateApiKey } from '../api/auth'
import { ApiError } from '../api/client'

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
		return <p>Validating API Key...</p>
	}

	if (isError) {
		return (
			<div>
				<p>Could not validate your API key: {error.message}</p>
				<button onClick={() => void refetch()}>
					Try again
				</button>
			</div>
		)
	}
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
