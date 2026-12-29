import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Check, Copy, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { createEndpoint, fetchEndpoints, updateEndpoint } from '@/api/endpoints'
import type { Endpoint } from '@/types/endpoint'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useWorkspace } from '@/context/workspace-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from '@/components/ui/table'

type CreateStage = 'form' | 'secret'

function isValidEndpointUrl(value: string): boolean {
	try {
		const url = new URL(value)
		return url.protocol === 'http:' || url.protocol === 'https:'
	} catch {
		return false
	}
}

function EndpointsPage() {
	const queryClient = useQueryClient()
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id
	const [dialogOpen, setDialogOpen] = useState(false)
	const [stage, setStage] = useState<CreateStage>('form')
	const [url, setUrl] = useState('')
	const [formError, setFormError] = useState('')
	const [isCreating, setIsCreating] = useState(false)
	const [createdSecret, setCreatedSecret] = useState<string | null>(null)
	const [createdEndpoint, setCreatedEndpoint] = useState<Pick<Endpoint, 'id' | 'url'> | null>(null)
	const [copied, setCopied] = useState(false)
	const [pendingToggleId, setPendingToggleId] = useState<string | null>(null)

	const { data, isPending, isError, error } = useQuery({
		queryKey: ['ws', workspaceId, 'endpoints'],
		queryFn: () => fetchEndpoints(workspaceId),
	})

	const toggleMutation = useMutation({
		mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => updateEndpoint(workspaceId, id, enabled),
		onMutate: ({ id }) => {
			setPendingToggleId(id)
		},
		onSuccess: (_endpoint, variables) => {
			toast.success(variables.enabled ? 'Endpoint enabled' : 'Endpoint disabled')
			void queryClient.invalidateQueries({ queryKey: ['ws', workspaceId, 'endpoints'] })
		},
		onError: (err) => {
			toast.error(err instanceof Error ? err.message : 'Failed to update endpoint')
		},
		onSettled: () => {
			setPendingToggleId(null)
		},
	})

	function resetDialog() {
		setStage('form')
		setUrl('')
		setFormError('')
		setIsCreating(false)
		setCreatedSecret(null)
		setCreatedEndpoint(null)
		setCopied(false)
	}

	function openDialog() {
		resetDialog()
		setDialogOpen(true)
	}

	function closeDialog() {
		if (isCreating) return
		if (stage === 'secret') return
		setDialogOpen(false)
		resetDialog()
	}

	function acknowledgeSecret() {
		setDialogOpen(false)
		resetDialog()
	}

	useEffect(() => {
		if (!dialogOpen) return

		function onKeyDown(event: KeyboardEvent) {
			if (event.key === 'Escape') {
				event.preventDefault()
				if (stage === 'form' && !isCreating) {
					setDialogOpen(false)
					resetDialog()
				}
			}
		}

		window.addEventListener('keydown', onKeyDown)
		return () => window.removeEventListener('keydown', onKeyDown)
	}, [dialogOpen, isCreating, stage])

	async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const trimmedUrl = url.trim()

		if (!trimmedUrl) {
			setFormError('Endpoint URL is required.')
			return
		}
		if (!isValidEndpointUrl(trimmedUrl)) {
			setFormError('Enter a valid HTTP or HTTPS URL.')
			return
		}

		setFormError('')
		setIsCreating(true)

		try {
			const response = await createEndpoint(workspaceId, trimmedUrl)
			const secret = response.signingSecret
			setCreatedEndpoint({ id: response.id, url: response.url })
			setCreatedSecret(secret)
			setStage('secret')
			setCopied(false)
			void queryClient.invalidateQueries({ queryKey: ['ws', workspaceId, 'endpoints'] })
		} catch (err) {
			setFormError(err instanceof Error ? err.message : 'Failed to create endpoint')
		} finally {
			setIsCreating(false)
		}
	}

	async function handleCopySecret() {
		if (!createdSecret) return
		try {
			await navigator.clipboard.writeText(createdSecret)
			setCopied(true)
			toast.success('Signing secret copied')
		} catch {
			setCopied(false)
			toast.error('Could not copy signing secret')
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex items-end justify-between gap-4">
				<div>
					<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Configuration</p>
					<h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">Endpoints</h1>
					<p className="mt-1 text-[13px] text-muted-foreground">
						Manage webhook destinations and their signing secrets.
					</p>
				</div>
				<Button onClick={openDialog}>
					<Plus className="size-4" />
					Add endpoint
				</Button>
			</div>

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-border pb-4">
					<div className="flex items-center justify-between gap-4">
						<div>
							<CardTitle>Registered endpoints</CardTitle>
							<CardDescription className="mt-1">
								Endpoints receive deliveries for ingested events.
							</CardDescription>
						</div>
						<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{data?.endpoints.length ?? 0} total
						</div>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					{isPending ? (
						<div className="flex items-center gap-3 px-5 py-10 text-muted-foreground">
							<Loader2 className="size-4 animate-spin text-primary" />
							<span className="text-[13px]">Loading endpoints...</span>
						</div>
					) : isError ? (
						<div className="flex items-start gap-3 px-5 py-6">
							<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
								<AlertCircle className="size-4" />
							</div>
							<div>
								<p className="text-[14px] font-medium text-foreground">Failed to load endpoints</p>
								<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
							</div>
						</div>
					) : data.endpoints.length === 0 ? (
						<div className="px-6 py-14 text-center">
							<div className="mx-auto mb-4 flex size-10 items-center justify-center rounded-lg border border-border bg-surface-container text-muted-foreground">
								<Plus className="size-5" />
							</div>
							<p className="text-[14px] font-medium text-foreground">No endpoints yet</p>
							<p className="mt-1 text-[13px] text-muted-foreground">
								Add an endpoint to start receiving webhook deliveries.
							</p>
							<Button variant="outline" size="sm" className="mt-4" onClick={openDialog}>
								Add endpoint
							</Button>
						</div>
					) : (
						<Table>
							<TableHeader className="bg-surface-container/40">
								<TableRow className="hover:bg-transparent">
									<TableHead>Endpoint</TableHead>
									<TableHead>Endpoint ID</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Created</TableHead>
									<TableHead className="text-right">Action</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.endpoints.map((endpoint) => {
									const isRowPending = toggleMutation.isPending && pendingToggleId === endpoint.id
									return (
										<TableRow key={endpoint.id}>
											<TableCell>
												<span className="block max-w-[360px] break-all font-mono text-[12px] text-foreground" title={endpoint.url}>
													{endpoint.url}
												</span>
											</TableCell>
											<TableCell>
												<span className="font-mono text-[12px] text-muted-foreground">{endpoint.id}</span>
											</TableCell>
											<TableCell>
												<Badge variant={endpoint.enabled ? 'succeeded' : 'disabled'}>
													<span className="size-1.5 rounded-full bg-current opacity-80" />
													{endpoint.enabled ? 'Enabled' : 'Disabled'}
												</Badge>
											</TableCell>
											<TableCell>
												<div className="flex flex-col">
													<span className="font-mono text-[12px] tabular-nums text-foreground">{formatDateTime(endpoint.createdAt)}</span>
													<span className="text-[11px] text-muted-foreground">{formatRelative(endpoint.createdAt)}</span>
												</div>
											</TableCell>
											<TableCell className="text-right">
												<Button
													variant="outline"
													size="sm"
													disabled={isRowPending}
													onClick={() => toggleMutation.mutate({ id: endpoint.id, enabled: !endpoint.enabled })}
												>
													{isRowPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
													{endpoint.enabled ? 'Disable' : 'Enable'}
												</Button>
											</TableCell>
										</TableRow>
									)
								})}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>

			{dialogOpen ? (
				<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
					<button
						type="button"
						aria-label="Close dialog"
						className="absolute inset-0 bg-black/55"
						onClick={closeDialog}
						tabIndex={stage === 'secret' ? -1 : 0}
					/>
					<div
						role="dialog"
						aria-modal="true"
						aria-labelledby="endpoint-dialog-title"
						className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-surface-low p-6 shadow-lg"
					>
						<div className="flex items-start justify-between gap-4">
							<div>
								<p className="font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">
									{stage === 'form' ? 'Register endpoint' : 'Signing secret'}
								</p>
								<h2 id="endpoint-dialog-title" className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-foreground">
									{stage === 'form' ? 'Add endpoint' : 'Save your signing secret'}
								</h2>
								<p className="mt-1 text-[13px] leading-5 text-muted-foreground">
									{stage === 'form'
										? 'Relaybox will deliver matching events to this URL.'
										: 'This secret is shown only once and cannot be retrieved later.'}
								</p>
							</div>
							{stage === 'form' ? (
								<Button variant="ghost" size="icon" onClick={closeDialog} disabled={isCreating} aria-label="Close">
									<X className="size-4" />
								</Button>
							) : null}
						</div>

						{stage === 'form' ? (
							<form onSubmit={handleCreate} className="mt-5 space-y-4">
								<label className="block">
									<span className="mb-2 block text-[12px] font-medium text-muted-foreground">Endpoint URL</span>
									<Input
										type="url"
										value={url}
										onChange={(e) => setUrl(e.target.value)}
										placeholder="https://example.com/webhooks/relaybox"
										className="font-mono text-[12px]"
										autoComplete="off"
										spellCheck={false}
										disabled={isCreating}
										required
									/>
								</label>

								{formError ? (
									<div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
										{formError}
									</div>
								) : null}

								<div className="flex items-center justify-end gap-2 pt-1">
									<Button type="button" variant="outline" onClick={closeDialog} disabled={isCreating}>
										Cancel
									</Button>
									<Button type="submit" disabled={isCreating || !url.trim()}>
										{isCreating ? <Loader2 className="size-4 animate-spin" /> : null}
										{isCreating ? 'Creating...' : 'Create endpoint'}
									</Button>
								</div>
							</form>
						) : (
							<div className="mt-5 space-y-4">
								<div className="rounded-md border border-status-pending/30 bg-status-pending-bg/40 px-3 py-2 text-[12px] leading-5 text-status-pending-fg">
									Copy and store this signing secret now. For security, Relaybox will not show it again.
								</div>

								{createdEndpoint ? (
									<div className="space-y-1">
										<p className="text-[11px] font-medium tracking-[0.02em] text-muted-foreground uppercase">Endpoint</p>
										<p className="break-all font-mono text-[12px] text-foreground">{createdEndpoint.url}</p>
										<p className="break-all font-mono text-[11px] text-muted-foreground">{createdEndpoint.id}</p>
									</div>
								) : null}

								<div className="space-y-2">
									<div className="flex items-center justify-between gap-3">
										<p className="text-[12px] font-medium text-muted-foreground">Signing secret</p>
										<Button type="button" variant="outline" size="sm" onClick={() => void handleCopySecret()}>
											{copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
											{copied ? 'Copied' : 'Copy secret'}
										</Button>
									</div>
									<div className="rounded-md border border-border bg-surface-lowest px-3 py-3">
										<code className="block break-all font-mono text-[12px] leading-6 text-foreground">{createdSecret}</code>
									</div>
									<p className="text-[12px] text-muted-foreground">
										Use this value to verify webhook signatures. It is not stored in this dashboard.
									</p>
								</div>

								<div className="flex items-center justify-end pt-1">
									<Button type="button" onClick={acknowledgeSecret}>
										I’ve saved the secret
									</Button>
								</div>
							</div>
						)}
					</div>
				</div>
			) : null}
		</div>
	)
}

export default EndpointsPage
