import { useParams, Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { fetchEvent } from '../api/events'
import { useWorkspace } from '../context/workspace-context'
import { formatDateTime, formatRelative } from '@/lib/format'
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
import { AlertCircle, ArrowLeft, ArrowUpRight, Loader2 } from 'lucide-react'
import { JsonViewer } from '@/components/ui/json-viewer'

function statusVariant(status: string) {
	switch (status) {
		case 'SUCCEEDED':
			return 'succeeded'
		case 'PENDING':
			return 'pending'
		case 'IN_FLIGHT':
			return 'processing'
		case 'DEAD':
			return 'dead'
		default:
			return 'default'
	}
}

function EventDetailPage() {
	const { eventId } = useParams()
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id

	const {
		data,
		isPending,
		isError,
		error,
	} = useQuery({
		queryKey: ['ws', workspaceId, 'events', eventId],
		queryFn: () => fetchEvent(workspaceId, eventId!),
		enabled: Boolean(eventId),
	})

	if (isPending) {
		return (
			<div className="space-y-6">
				<BackLink />
				<Card>
					<CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
						<Loader2 className="size-4 animate-spin text-primary" />
						<span className="text-[13px]">Loading event...</span>
					</CardContent>
				</Card>
			</div>
		)
	}

	if (isError) {
		return (
			<div className="space-y-6">
				<BackLink />
				<Card className="border-status-dead/20">
					<CardContent className="flex items-start gap-3 py-6">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<p className="text-[14px] font-medium text-foreground">Failed to load event</p>
							<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
						</div>
					</CardContent>
				</Card>
			</div>
		)
	}

	const event = data.event

	return (
		<div className="space-y-6">
			<div className="space-y-4">
				<BackLink />
				<div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
					<div>
						<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Event detail</p>
						<h1 className="font-mono text-[24px] font-semibold tracking-[-0.01em] text-foreground">{event.eventType}</h1>
						<p className="mt-1 font-mono text-[12px] text-muted-foreground">{event.id}</p>
					</div>
					<div className="rounded-md border border-border bg-surface-low px-3 py-2">
						<p className="text-[11px] text-muted-foreground">Created</p>
						<p className="mt-0.5 font-mono text-[12px] tabular-nums text-foreground">{formatDateTime(event.createdAt)}</p>
					</div>
				</div>
			</div>

			<div className="grid gap-4 lg:grid-cols-3">
				<Card className="lg:col-span-1">
					<CardHeader>
						<CardTitle>Event metadata</CardTitle>
						<CardDescription>Identifiers and ingestion details.</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<Meta label="Event ID" value={event.id} mono />
						<Meta label="Event type" value={event.eventType} mono />
						<Meta label="Created at" value={formatDateTime(event.createdAt)} hint={formatRelative(event.createdAt)} mono />
						<Meta label="Idempotency key" value={event.idempotencyKey ?? 'Not provided'} mono={Boolean(event.idempotencyKey)} />
					</CardContent>
				</Card>

				<Card className="overflow-hidden lg:col-span-2">
					<CardHeader className="border-b border-border pb-4">
						<CardTitle>Payload</CardTitle>
						<CardDescription>Raw event payload as received.</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<JsonViewer value={event.payload} />
					</CardContent>
				</Card>
			</div>

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-border pb-4">
					<div className="flex items-center justify-between gap-4">
						<div>
							<CardTitle>Deliveries</CardTitle>
							<CardDescription>Delivery attempts created for this event.</CardDescription>
						</div>
						<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{event.deliveries.length} total
						</div>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					{event.deliveries.length === 0 ? (
						<div className="px-5 py-10 text-center">
							<p className="text-[14px] font-medium text-foreground">No deliveries</p>
							<p className="mt-1 text-[13px] text-muted-foreground">No deliveries were created for this event.</p>
						</div>
					) : (
						<Table>
							<TableHeader className="bg-surface-container/40">
								<TableRow className="hover:bg-transparent">
									<TableHead>Delivery ID</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Retries</TableHead>
									<TableHead>Next attempt</TableHead>
									<TableHead className="w-12"></TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{event.deliveries.map((delivery) => (
									<TableRow key={delivery.id}>
										<TableCell>
											<Link
												to={`/deliveries/${delivery.id}`}
												className="font-mono text-[12px] text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
											>
												{delivery.id}
											</Link>
										</TableCell>
										<TableCell>
											<Badge variant={statusVariant(delivery.status)}>
												<span className="size-1.5 rounded-full bg-current opacity-80" />
												{delivery.status}
											</Badge>
										</TableCell>
										<TableCell>
											<span className="font-mono text-[12px] tabular-nums text-foreground">{delivery.retryCount}</span>
										</TableCell>
										<TableCell>
											<span className="font-mono text-[12px] tabular-nums text-muted-foreground">
												{formatDateTime(delivery.nextAttemptAt)}
											</span>
										</TableCell>
										<TableCell className="text-right">
											<Button variant="ghost" size="icon" asChild className="size-8 text-muted-foreground">
												<Link to={`/deliveries/${delivery.id}`} aria-label={`Inspect delivery ${delivery.id}`}>
													<ArrowUpRight className="size-4" />
												</Link>
											</Button>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>
		</div>
	)
}

function Meta({ label, value, hint, mono }: { label: string; value: string; hint?: string; mono?: boolean }) {
	return (
		<div>
			<dt className="text-[11px] font-medium tracking-[0.02em] text-muted-foreground uppercase">{label}</dt>
			<dd className={mono ? 'mt-1 break-all font-mono text-[12px] text-foreground' : 'mt-1 text-[13px] text-foreground'}>
				{value}
				{hint ? <span className="ml-1.5 text-muted-foreground">({hint})</span> : null}
			</dd>
		</div>
	)
}

function BackLink() {
	return (
		<Button variant="ghost" size="sm" asChild className="-ml-2 w-fit text-muted-foreground">
			<Link to="/events">
				<ArrowLeft className="size-4" />
				Back to events
			</Link>
		</Button>
	)
}

export default EventDetailPage
