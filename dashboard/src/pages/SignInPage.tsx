import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function SignInPage() {
	const [email, setEmail] = useState('')
	const [password, setPassword] = useState('')
	const [formError, setFormError] = useState('')
	const [isSubmitting, setIsSubmitting] = useState(false)
	const navigate = useNavigate()
	const location = useLocation()

	const state = location.state as { from?: unknown } | null
	const rawFrom = typeof state?.from === 'string' ? state.from : ''
	const from = rawFrom.startsWith('/') && !rawFrom.startsWith('//') ? rawFrom : '/overview'

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()

		const trimmedEmail = email.trim()
		if (!trimmedEmail || !password) {
			setFormError('Email and password are required.')
			return
		}

		setFormError('')
		setIsSubmitting(true)

		const { error } = await authClient.signIn.email({
			email: trimmedEmail,
			password,
		})

		if (error) {
			setFormError(error.message || 'Unable to sign in. Please check your credentials and try again.')
			setIsSubmitting(false)
			return
		}

		navigate(from, { replace: true })
	}

	return (
		<AuthLayout
			title="Sign in"
			description="Sign in to your account to inspect events and delivery attempts."
			footer={
				<>
					Don&apos;t have an account?{' '}
					<Link to="/sign-up" className="font-medium text-primary hover:underline">
						Create one
					</Link>
				</>
			}
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				<label className="block">
					<span className="mb-2 block text-[12px] font-medium text-muted-foreground">Email</span>
					<Input
						type="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="you@example.com"
						autoComplete="email"
						required
						disabled={isSubmitting}
					/>
				</label>

				<label className="block">
					<span className="mb-2 block text-[12px] font-medium text-muted-foreground">Password</span>
					<Input
						type="password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						placeholder="Enter your password"
						autoComplete="current-password"
						required
						disabled={isSubmitting}
					/>
				</label>

				{formError && (
					<div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
						{formError}
					</div>
				)}

				<Button type="submit" className="w-full" disabled={isSubmitting || !email.trim() || !password}>
					{isSubmitting && <Loader2 className="size-4 animate-spin" />}
					{isSubmitting ? 'Signing in...' : 'Sign in'}
				</Button>
			</form>
		</AuthLayout>
	)
}
