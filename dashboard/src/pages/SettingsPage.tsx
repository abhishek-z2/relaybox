import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Check, Copy, KeyRound, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { createApiKey, fetchApiKeys, revokeApiKey } from '../api/api-keys'
import type { CreateApiKeyResponse } from '../types/api-key'
import { formatDateTime, formatRelative } from '../lib/format'
import { useWorkspace } from '../context/workspace-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from '@/components/ui/table'

type DialogStage = 'confirm' | 'secret'

function SettingsPage() {
	const queryClient = useQueryClient()
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id
	const isOwner = activeWorkspace!.membership.role === 'OWNER'
	const [dialogOpen, setDialogOpen] = useState(false)
	const [stage, setStage] = useState<DialogStage>('confirm')
	const [formError, setFormError] = useState('')
	const [createdKey, setCreatedKey] = useState<CreateApiKeyResponse | null>(null)
	const [copied, setCopied] = useState(false)
	const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null)

	const { data, isPending, isError, error } = useQuery({
		queryKey: ['ws', workspaceId, 'api-keys'],
		queryFn: () => fetchApiKeys(workspaceId),
	})

	const createMutation = useMutation({
		mutationFn: () => createApiKey(workspaceId),
		onSuccess: (response) => {
			setCreatedKey(response)
			setStage('secret')
			setCopied(false)
			setFormError('')
			void queryClient.invalidateQueries({ queryKey: ['ws', workspaceId, 'api-keys'] })
		},
		onError: (err) => {
			setFormError(err instanceof Error ? err.message : 'Failed to create API key')
		},
	})

	const revokeMutation = useMutation({
		mutationFn: (id: string) => revokeApiKey(workspaceId, id),
		onMutate: (id) => {
			setPendingRevokeId(id)
		},
		onSuccess: () => {
			toast.success('API key revoked')
			void queryClient.invalidateQueries({ queryKey: ['ws', workspaceId, 'api-keys'] })
		},
		onError: (err) => {
			toast.error(err instanceof Error ? err.message : 'Failed to revoke API key')
		},
		onSettled: () => {
			setPendingRevokeId(null)
		},
	})

	function resetDialog() {
		setStage('confirm')
		setFormError('')
		setCreatedKey(null)
		setCopied(false)
	}

	function openDialog() {
		resetDialog()
		setDialogOpen(true)
	}

	function closeDialog() {
		if (createMutation.isPending || stage === 'secret') return
		setDialogOpen(false)
		resetDialog()
	}

	function acknowledgeKey() {
		setDialogOpen(false)
		resetDialog()
	}

	useEffect(() => {
		if (!dialogOpen) return

		function onKeyDown(event: KeyboardEvent) {
			if (event.key === 'Escape') {
				event.preventDefault()
				if (stage === 'confirm' && !createMutation.isPending) {
					setDialogOpen(false)
					resetDialog()
				}
			}
		}

		window.addEventListener('keydown', onKeyDown)
		return () => window.removeEventListener('keydown', onKeyDown)
	}, [dialogOpen, stage, createMutation.isPending])

	async function handleCopyKey() {
		if (!createdKey) return
		try {
			await navigator.clipboard.writeText(createdKey.apiKey)
			setCopied(true)
			toast.success('API key copied')
		} catch {
			setCopied(false)
			toast.error('Could not copy API key')
		}
	}

	const activeCount = data?.apiKeys.filter((item) => item.revokedAt === null).length ?? 0
	const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
	const curlSnippet = createdKey
		? `curl -X POST ${origin}/api/events \\\n  -H "Authorization: Bearer ${createdKey.apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"eventType":"order.created","payload":{"orderId":"123"}}'`
		: ''

	return (
		<div className="space-y-6">
			<div className="flex items-end justify-between gap-4">
				<div>
					<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Configuration</p>
					<h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">Settings</h1>
					<p className="mt-1 text-[13px] text-muted-foreground">
						Manage API keys for ingesting events into this workspace.
					</p>
				</div>
				{isOwner ? (
					<Button onClick={openDialog}>
						<Plus className="size-4" />
						Create API key
					</Button>
				) : null}
			</div>

			{!isOwner ? (
				<div className="flex items-start gap-3 rounded-md border border-status-pending/30 bg-status-pending-bg/40 px-4 py-3">
					<AlertCircle className="mt-0.5 size-4 shrink-0 text-status-pending-fg" />
					<p className="text-[13px] text-status-pending-fg">
						Only workspace owners can create or revoke API keys.
					</p>
				</div>
			) : null}

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-border pb-4">
					<div className="flex items-center justify-between gap-4">
						<div>
							<CardTitle>API keys</CardTitle>
							<CardDescription className="mt-1">
								Use an active key in the Authorization header to send events to Relaybox.
							</CardDescription>
						</div>
						<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{activeCount} active
						</div>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					{isPending ? (
						<div className="flex items-center gap-3 px-5 py-10 text-muted-foreground">
							<Loader2 className="size-4 animate-spin text-primary" />
							<span className="text-[13px]">Loading API keys...</span>
						</div>
					) : isError ? (
						<div className="flex items-start gap-3 px-5 py-6">
							<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
								<AlertCircle className="size-4" />
							</div>
							<div>
								<p className="text-[14px] font-medium text-foreground">Failed to load API keys</p>
								<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
							</div>
						</div>
					) : data.apiKeys.length === 0 ? (
						<div className="px-6 py-14 text-center">
							<div className="mx-auto mb-4 flex size-10 items-center justify-center rounded-lg border border-border bg-surface-container text-muted-foreground">
								<KeyRound className="size-5" />
							</div>
							<p className="text-[14px] font-medium text-foreground">No API keys yet</p>
							<p className="mt-1 text-[13px] text-muted-foreground">
								Create a key to start sending events from your application.
							</p>
							{isOwner ? (
								<Button variant="outline" size="sm" className="mt-4" onClick={openDialog}>
									Create API key
								</Button>
							) : null}
						</div>
					) : (
						<Table>
							<TableHeader className="bg-surface-container/40">
								<TableRow className="hover:bg-transparent">
									<TableHead>Key ID</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Created</TableHead>
									<TableHead>Revoked</TableHead>
									<TableHead className="text-right">Action</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.apiKeys.map((item) => {
									const isRowPending = pendingRevokeId === item.id
									const isActive = item.revokedAt === null
									return (
										<TableRow key={item.id}>
											<TableCell>
												<span className="font-mono text-[12px] text-foreground">{item.id}</span>
											</TableCell>
											<TableCell>
												<Badge variant={isActive ? 'succeeded' : 'disabled'}>
													<span className="size-1.5 rounded-full bg-current opacity-80" />
													{isActive ? 'Active' : 'Revoked'}
												</Badge>
											</TableCell>
											<TableCell>
												<div className="flex flex-col">
													<span className="font-mono text-[12px] tabular-nums text-foreground">{formatDateTime(item.createdAt)}</span>
													<span className="text-[11px] text-muted-foreground">{formatRelative(item.createdAt)}</span>
												</div>
											</TableCell>
											<TableCell>
												<span className="font-mono text-[12px] tabular-nums text-muted-foreground">
													{formatDateTime(item.revokedAt)}
												</span>
											</TableCell>
											<TableCell className="text-right">
												{isActive && isOwner ? (
													<Button
														variant="outline"
														size="sm"
														disabled={isRowPending}
														onClick={() => revokeMutation.mutate(item.id)}
													>
														{isRowPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
														Revoke
													</Button>
												) : (
													<span className="text-[12px] text-muted-foreground">—</span>
												)}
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
						aria-labelledby="api-key-dialog-title"
						className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-surface-low p-6 shadow-lg"
					>
						<div className="flex items-start justify-between gap-4">
							<div>
								<p className="font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">
									{stage === 'confirm' ? 'Create API key' : 'Save your API key'}
								</p>
								<h2 id="api-key-dialog-title" className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-foreground">
									{stage === 'confirm' ? 'Create a new API key?' : 'Copy your API key now'}
								</h2>
								<p className="mt-1 text-[13px] leading-5 text-muted-foreground">
									{stage === 'confirm'
										? 'This key can ingest events into this workspace. You can revoke it at any time.'
										: 'This key is shown only once and cannot be retrieved later.'}
								</p>
							</div>
							{stage === 'confirm' ? (
								<Button variant="ghost" size="icon" onClick={closeDialog} disabled={createMutation.isPending} aria-label="Close">
									<X className="size-4" />
								</Button>
							) : null}
						</div>

						{stage === 'confirm' ? (
							<div className="mt-5 space-y-4">
								{formError ? (
									<div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
										{formError}
									</div>
								) : null}

								<div className="flex items-center justify-end gap-2 pt-1">
									<Button type="button" variant="outline" onClick={closeDialog} disabled={createMutation.isPending}>
										Cancel
									</Button>
									<Button type="button" onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
										{createMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
										{createMutation.isPending ? 'Creating...' : 'Create API key'}
									</Button>
								</div>
							</div>
						) : (
							<div className="mt-5 space-y-4">
								<div className="rounded-md border border-status-pending/30 bg-status-pending-bg/40 px-3 py-2 text-[12px] leading-5 text-status-pending-fg">
									Copy and store this API key now. For security, Relaybox will not show it again.
								</div>

								<div className="space-y-2">
									<div className="flex items-center justify-between gap-3">
										<p className="text-[12px] font-medium text-muted-foreground">API key</p>
										<Button type="button" variant="outline" size="sm" onClick={() => void handleCopyKey()}>
											{copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
											{copied ? 'Copied' : 'Copy key'}
										</Button>
									</div>
									<div className="rounded-md border border-border bg-surface-lowest px-3 py-3">
										<code className="block break-all font-mono text-[12px] leading-6 text-foreground">{createdKey?.apiKey}</code>
									</div>
								</div>

								<div className="space-y-2">
									<p className="text-[12px] font-medium text-muted-foreground">Send an event</p>
									<pre className="overflow-x-auto rounded-md border border-border bg-surface-lowest px-3 py-3 font-mono text-[11px] leading-5 text-foreground">
										<code>{curlSnippet}</code>
									</pre>
									<p className="text-[12px] text-muted-foreground">
										The key identifies this workspace; no X-Workspace-Id header is needed for ingestion.
									</p>
								</div>

								<div className="flex items-center justify-end pt-1">
									<Button type="button" onClick={acknowledgeKey}>
										I’ve saved the key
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

export default SettingsPage
