import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { AlertCircle, ArrowUpRight, Clock, Inbox, Loader2 } from 'lucide-react'
import { fetchOverview } from '@/api/overview'
import type { OverviewWindow } from '@/types/overview'
import { useWorkspace } from '@/context/workspace-context'
import { formatDateTime, formatRelative } from '@/lib/format'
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
import { cn } from '@/lib/utils'

const WINDOWS: OverviewWindow[] = ['1h', '24h', '7d', '30d']

function formatPercent(value: number | null): string {
	if (value === null) return '—'
	const normalized = value > 0 && value <= 1 ? value * 100 : value
	const rounded = Number.isInteger(normalized) ? String(normalized) : normalized.toFixed(1)
	return `${rounded}%`
}

function formatCount(value: number): string {
	return value.toLocaleString()
}

function failureLabel(httpStatus: number | null, error: string | null): string {
	if (httpStatus !== null) return `HTTP ${httpStatus}`
	if (error) return error
	return '—'
}

function OverviewPage() {
	const [window, setWindow] = useState<OverviewWindow>('24h')
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id

	const { data, isPending, isError, error, isFetching, isPlaceholderData } = useQuery({
		queryKey: ['ws', workspaceId, 'overview', window],
		queryFn: () => fetchOverview(workspaceId, window),
		placeholderData: keepPreviousData,
	})

	if (isPending) {
		return (
			<div className="space-y-6">
				<PageHeader window={window} onWindowChange={setWindow} isUpdating={false} />
				<Card>
					<CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
						<Loader2 className="size-4 animate-spin text-primary" />
						<span className="text-[13px]">Loading overview...</span>
					</CardContent>
				</Card>
			</div>
		)
	}

	if (isError) {
		return (
			<div className="space-y-6">
				<PageHeader window={window} onWindowChange={setWindow} isUpdating={false} />
				<Card className="border-status-dead/20">
					<CardContent className="flex items-start gap-3 py-6">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<p className="text-[14px] font-medium text-foreground">Failed to load overview</p>
							<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
						</div>
					</CardContent>
				</Card>
			</div>
		)
	}

	const updating = isFetching && isPlaceholderData
	const activeQueue = data.queue.pending + data.queue.inFlight

	return (
		<div className="space-y-6">
			<PageHeader window={window} onWindowChange={setWindow} isUpdating={updating} />

			<section aria-label="System health and queue state" className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-surface-low md:grid-cols-2 md:divide-x md:divide-y-0 lg:grid-cols-4">
				<MetricCard
					label="Events ingested"
					windowBadge={data.window}
					value={formatCount(data.metrics.events.ingested)}
					subValue={`${formatCount(data.metrics.events.eventTypes)} types`}
					dimmed={updating}
				/>
				<MetricCard
					label="Delivery success rate"
					windowBadge={data.window}
					value={formatPercent(data.metrics.deliveries.successRate)}
					subValue={data.metrics.deliveries.successRate === null ? '—' : `${formatCount(data.metrics.deliveries.succeeded)} ok`}
					subTone={data.metrics.deliveries.successRate === null ? 'muted' : 'success'}
					dimmed={updating}
				/>
				<QueueCard
					label="Active queue"
					live
					value={formatCount(activeQueue)}
					dimmed={updating}
					rows={[
						{ label: 'PENDING', count: data.queue.pending, tone: 'pending' },
						{ label: 'IN_FLIGHT', count: data.queue.inFlight, tone: 'processing' },
					]}
				/>
				<QueueCard
					label="Dead deliveries"
					live
					value={formatCount(data.queue.dead)}
					valueTone="dead"
					subValue="Exhausted retries"
					dimmed={updating}
				/>
			</section>

			<section className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
				<Card className="overflow-hidden xl:col-span-7">
					<CardHeader className="border-b border-border pb-4">
						<div className="flex items-start justify-between gap-4">
							<div>
								<CardTitle>Attention required</CardTitle>
								<CardDescription className="mt-1">
									Dead deliveries that exhausted backoff retries and require manual inspection.
								</CardDescription>
							</div>
							<span className="shrink-0 rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
								{data.attentionRequired.length} dead
							</span>
						</div>
					</CardHeader>
					<CardContent className="p-0">
						{data.attentionRequired.length === 0 ? (
							<div className="px-6 py-10 text-center">
								<p className="text-[14px] font-medium text-foreground">No dead deliveries</p>
								<p className="mt-1 text-[13px] text-muted-foreground">Deliveries that exhaust retries will appear here.</p>
							</div>
						) : (
							<Table>
								<TableHeader className="bg-surface-container/40">
									<TableRow className="hover:bg-transparent">
										<TableHead>Delivery &amp; Event</TableHead>
										<TableHead>Endpoint</TableHead>
										<TableHead>Failure</TableHead>
										<TableHead className="w-[88px] text-right">Action</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.attentionRequired.map((item) => (
										<TableRow key={item.deliveryId} className={updating ? 'opacity-60' : ''}>
											<TableCell>
												<div className="flex flex-col gap-0.5">
													<Link
														to={`/deliveries/${item.deliveryId}`}
														className="font-mono text-[12px] text-foreground underline-offset-4 hover:text-primary hover:underline"
													>
														{item.deliveryId}
													</Link>
													<span className="font-mono text-[11px] text-muted-foreground">{item.eventType}</span>
													<span className="font-mono text-[11px] text-muted-foreground/80">{item.eventId}</span>
												</div>
											</TableCell>
											<TableCell>
												<div className="flex flex-col gap-0.5">
													<span className="break-all font-mono text-[12px] text-foreground">{item.endpointUrl}</span>
													<span className="text-[11px] text-muted-foreground" title={formatDateTime(item.createdAt)}>
														{formatRelative(item.createdAt)}
													</span>
												</div>
											</TableCell>
											<TableCell>
												<div className="flex flex-col items-start gap-0.5">
													<span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-status-dead">
														<span className="size-1.5 rounded-full bg-status-dead" aria-hidden="true" />
														<span>{failureLabel(item.failure.httpStatus, item.failure.error)}</span>
													</span>
													<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
														DEAD · {item.attemptCount} {item.attemptCount === 1 ? 'attempt' : 'attempts'}
													</span>
												</div>
											</TableCell>
											<TableCell className="text-right">
												<Button variant="outline" size="sm" asChild className="h-7 px-2.5 text-[12px]">
													<Link to={`/deliveries/${item.deliveryId}`}>
														<span>View</span>
														<ArrowUpRight className="size-3.5" />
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

				<Card className="overflow-hidden xl:col-span-5">
					<CardHeader className="border-b border-border pb-4">
						<div className="flex items-start justify-between gap-4">
							<div>
								<CardTitle>Recent events</CardTitle>
								<CardDescription className="mt-1">
									Latest ingested events and fan-out delivery outcomes.
								</CardDescription>
							</div>
							<Button variant="ghost" size="sm" asChild className="shrink-0 text-muted-foreground">
								<Link to="/events">All events</Link>
							</Button>
						</div>
					</CardHeader>
					<CardContent className="p-0">
						{data.recentEvents.length === 0 ? (
							<div className="px-6 py-10 text-center">
								<div className="mx-auto mb-3 flex size-9 items-center justify-center rounded-lg border border-border bg-surface-container text-muted-foreground">
									<Inbox className="size-4" />
								</div>
								<p className="text-[14px] font-medium text-foreground">No recent events</p>
								<p className="mt-1 text-[13px] text-muted-foreground">Ingested events will appear here.</p>
							</div>
						) : (
							<div className={cn('divide-y divide-border', updating && 'opacity-60')}>
								{data.recentEvents.map((event) => (
									<Link
										key={event.id}
										to={`/events/${event.id}`}
										className="flex items-start justify-between gap-4 px-5 py-4 transition-colors duration-100 hover:bg-surface-high/40"
									>
										<div className="min-w-0 space-y-1.5">
											<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
												<span className="font-mono text-[13px] text-foreground">{event.eventType}</span>
												<span className="font-mono text-[11px] text-muted-foreground tabular-nums">{event.id}</span>
											</div>
											<DeliverySummary
												total={event.deliverySummary.total}
												succeeded={event.deliverySummary.succeeded}
												pending={event.deliverySummary.pending}
												inFlight={event.deliverySummary.inFlight}
												dead={event.deliverySummary.dead}
											/>
										</div>
										<span className="shrink-0 pt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums" title={formatDateTime(event.createdAt)}>
											{formatRelative(event.createdAt)}
										</span>
									</Link>
								))}
							</div>
						)}
					</CardContent>
				</Card>
			</section>
		</div>
	)
}

function PageHeader({
	window,
	onWindowChange,
	isUpdating,
}: {
	window: OverviewWindow
	onWindowChange: (window: OverviewWindow) => void
	isUpdating: boolean
}) {
	return (
		<div className="flex flex-wrap items-end justify-between gap-4">
			<div>
				<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Monitoring</p>
				<div className="flex items-center gap-3">
					<h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">Operational overview</h1>
					{isUpdating ? (
						<span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-container px-2 py-1 font-mono text-[11px] text-muted-foreground">
							<Loader2 className="size-3 animate-spin text-primary" />
							Updating
						</span>
					) : null}
				</div>
				<p className="mt-1 text-[13px] text-muted-foreground">
					Historical delivery metrics and live queue snapshot.
				</p>
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<div role="group" aria-label="Historical time window" className="inline-flex items-center gap-0.5 rounded-md border border-border bg-surface-low p-1">
					{WINDOWS.map((value) => {
						const active = value === window
						return (
							<button
								key={value}
								type="button"
								aria-pressed={active}
								onClick={() => onWindowChange(value)}
								className={cn(
									'rounded px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors duration-100',
									active
										? 'bg-surface-high text-foreground'
										: 'text-muted-foreground hover:text-foreground'
								)}
							>
								{value}
							</button>
						)
					})}
				</div>
				<div className="hidden items-center gap-1.5 rounded-md border border-border bg-surface-low px-2.5 py-1.5 text-muted-foreground sm:flex">
					<Clock className="size-3.5" />
					<span className="font-mono text-[11px]">window {window}</span>
				</div>
			</div>
		</div>
	)
}

function MetricCard({
	label,
	windowBadge,
	value,
	subValue,
	subTone = 'muted',
	dimmed,
}: {
	label: string
	windowBadge: OverviewWindow
	value: string
	subValue: string
	subTone?: 'muted' | 'success'
	dimmed: boolean
}) {
	return (
		<div className={cn('flex flex-col justify-between gap-3 px-5 py-4', dimmed && 'opacity-60')}>
			<div className="flex items-center justify-between gap-3">
				<span className="text-[12px] font-medium text-muted-foreground">{label}</span>
				<span className="font-mono text-[11px] text-muted-foreground tabular-nums">{windowBadge}</span>
			</div>
			<div className="flex items-baseline justify-between gap-3">
				<span className="font-mono text-[28px] font-semibold tracking-[-0.02em] text-foreground tabular-nums">{value}</span>
				<span className={cn('font-mono text-[11px] tabular-nums', subTone === 'success' ? 'text-status-succeeded' : 'text-muted-foreground')}>
					{subValue}
				</span>
			</div>
		</div>
	)
}

function QueueCard({
	label,
	live,
	value,
	valueTone = 'default',
	subValue,
	rows,
	dimmed,
}: {
	label: string
	live: boolean
	value: string
	valueTone?: 'default' | 'dead'
	subValue?: string
	rows?: Array<{ label: 'PENDING' | 'IN_FLIGHT'; count: number; tone: 'pending' | 'processing' }>
	dimmed: boolean
}) {
	return (
		<div className={cn('flex flex-col justify-between gap-3 px-5 py-4', dimmed && 'opacity-60')}>
			<div className="flex items-center justify-between gap-3">
				<span className="text-[12px] font-medium text-muted-foreground">{label}</span>
				{live ? (
					<span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-status-processing">
						<span className="size-1.5 rounded-full bg-status-processing" aria-hidden="true" />
						<span>LIVE</span>
					</span>
				) : null}
			</div>
			<div className="flex items-end justify-between gap-3">
				<span className={cn('font-mono text-[28px] font-semibold tracking-[-0.02em] tabular-nums', valueTone === 'dead' ? 'text-status-dead' : 'text-foreground')}>
					{value}
				</span>
				{rows ? (
					<div className="flex flex-col items-end gap-1">
						{rows.map((row) => (
							<span
								key={row.label}
								className={cn(
									'inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums',
									row.tone === 'pending' ? 'text-status-pending' : 'text-status-processing'
								)}
							>
								<span className={cn('size-1.5 rounded-full', row.tone === 'pending' ? 'bg-status-pending' : 'bg-status-processing')} aria-hidden="true" />
								<span>{formatCount(row.count)} {row.label}</span>
							</span>
						))}
					</div>
				) : subValue ? (
					<span className="font-mono text-[11px] text-muted-foreground">{subValue}</span>
				) : null}
			</div>
		</div>
	)
}

function DeliverySummary({
	total,
	succeeded,
	pending,
	inFlight,
	dead,
}: {
	total: number
	succeeded: number
	pending: number
	inFlight: number
	dead: number
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
			<StatusChip tone="succeeded" label={`${succeeded}/${total} SUCCEEDED`} />
			{inFlight > 0 ? <StatusChip tone="processing" label={`${inFlight} IN_FLIGHT`} /> : null}
			{pending > 0 ? <StatusChip tone="pending" label={`${pending} PENDING`} /> : null}
			{dead > 0 ? <StatusChip tone="dead" label={`${dead} DEAD`} /> : null}
		</div>
	)
}

function StatusChip({ tone, label }: { tone: 'succeeded' | 'processing' | 'pending' | 'dead'; label: string }) {
	const styles = {
		succeeded: { text: 'text-status-succeeded', dot: 'bg-status-succeeded' },
		processing: { text: 'text-status-processing', dot: 'bg-status-processing' },
		pending: { text: 'text-status-pending', dot: 'bg-status-pending' },
		dead: { text: 'text-status-dead', dot: 'bg-status-dead' },
	}[tone]

	return (
		<span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums', styles.text)}>
			<span className={cn('size-1.5 rounded-full', styles.dot)} aria-hidden="true" />
			<span>{label}</span>
		</span>
	)
}

export default OverviewPage
