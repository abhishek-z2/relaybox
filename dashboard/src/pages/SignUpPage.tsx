import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function SignUpPage() {
	const [name, setName] = useState('')
	const [email, setEmail] = useState('')
	const [password, setPassword] = useState('')
	const [formError, setFormError] = useState('')
	const [isSubmitting, setIsSubmitting] = useState(false)
	const navigate = useNavigate()

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()

		const trimmedName = name.trim()
		const trimmedEmail = email.trim()
		if (!trimmedName || !trimmedEmail) {
			setFormError('Name and email are required.')
			return
		}
		if (password.length < 8) {
			setFormError('Password must be at least 8 characters.')
			return
		}

		setFormError('')
		setIsSubmitting(true)

		const { error } = await authClient.signUp.email({
			name: trimmedName,
			email: trimmedEmail,
			password,
		})

		if (error) {
			setFormError(error.message || 'Unable to create account. Please try again.')
			setIsSubmitting(false)
			return
		}

		navigate('/overview', { replace: true })
	}

	return (
		<AuthLayout
			title="Create account"
			description="Create an account to start receiving and tracking webhooks."
			footer={
				<>
					Already have an account?{' '}
					<Link to="/sign-in" className="font-medium text-primary hover:underline">
						Sign in
					</Link>
				</>
			}
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				<label className="block">
					<span className="mb-2 block text-[12px] font-medium text-muted-foreground">Name</span>
					<Input
						type="text"
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Your name"
						autoComplete="name"
						required
						disabled={isSubmitting}
					/>
				</label>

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
						placeholder="At least 8 characters"
						autoComplete="new-password"
						minLength={8}
						required
						disabled={isSubmitting}
					/>
				</label>

				{formError && (
					<div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
						{formError}
					</div>
				)}

				<Button type="submit" className="w-full" disabled={isSubmitting || !name.trim() || !email.trim() || password.length < 8}>
					{isSubmitting && <Loader2 className="size-4 animate-spin" />}
					{isSubmitting ? 'Creating account...' : 'Create account'}
				</Button>
			</form>
		</AuthLayout>
	)
}
