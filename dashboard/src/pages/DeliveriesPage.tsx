import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { AlertCircle, ArrowUpRight, Loader2, Send } from 'lucide-react'
import { fetchDeliveries } from '@/api/deliveries'
import { fetchEndpoints } from '@/api/endpoints'
import type { DeliveryStatus } from '@/types/delivery'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useWorkspace } from '@/context/workspace-context'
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
import { cn } from '@/lib/utils'

type StatusFilter = 'ALL' | DeliveryStatus

const STATUS_FILTERS: Array<{ label: string; value: StatusFilter }> = [
	{ label: 'All', value: 'ALL' },
	{ label: 'Pending', value: 'PENDING' },
	{ label: 'In flight', value: 'IN_FLIGHT' },
	{ label: 'Succeeded', value: 'SUCCEEDED' },
	{ label: 'Dead', value: 'DEAD' },
]

function deliveryStatusVariant(status: DeliveryStatus) {
	switch (status) {
		case 'SUCCEEDED':
			return 'succeeded'
		case 'PENDING':
			return 'pending'
		case 'IN_FLIGHT':
			return 'processing'
		case 'DEAD':
			return 'dead'
	}
}

function deliveryRowTint(status: DeliveryStatus) {
	switch (status) {
		case 'SUCCEEDED':
			return 'bg-status-succeeded-bg/30 hover:bg-status-succeeded-bg/50'
		case 'PENDING':
			return 'bg-status-pending-bg/30 hover:bg-status-pending-bg/50'
		case 'IN_FLIGHT':
			return 'bg-status-processing-bg/30 hover:bg-status-processing-bg/50'
		case 'DEAD':
			return 'bg-status-dead-bg/30 hover:bg-status-dead-bg/50'
	}
}

function DeliveriesPage() {
	const navigate = useNavigate()
	const [page, setPage] = useState(1)
	const [status, setStatus] = useState<StatusFilter>('ALL')
	const [endpointId, setEndpointId] = useState('')
	const limit = 25
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id

	const { data, isPending, isError, error, isFetching, isPlaceholderData } = useQuery({
		queryKey: ['ws', workspaceId, 'deliveries', page, { limit, status, endpointId }],
		queryFn: () =>
			fetchDeliveries(workspaceId, {
				page,
				limit,
				status: status === 'ALL' ? undefined : status,
				endpointId: endpointId || undefined,
			}),
		placeholderData: keepPreviousData,
	})

	const endpointsQuery = useQuery({
		queryKey: ['ws', workspaceId, 'endpoints'],
		queryFn: () => fetchEndpoints(workspaceId),
	})

	const updating = isFetching && isPlaceholderData

	if (isPending) {
		return (
			<div className="space-y-6">
				<PageHeader />
				<Filters
					status={status}
					endpointId={endpointId}
					endpoints={endpointsQuery.data?.endpoints ?? []}
					endpointsLoading={endpointsQuery.isPending}
					onStatusChange={(value) => {
						setStatus(value)
						setPage(1)
					}}
					onEndpointChange={(value) => {
						setEndpointId(value)
						setPage(1)
					}}
				/>
				<Card>
					<CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
						<Loader2 className="size-4 animate-spin text-primary" />
						<span className="text-[13px]">Loading deliveries...</span>
					</CardContent>
				</Card>
			</div>
		)
	}

	if (isError) {
		return (
			<div className="space-y-6">
				<PageHeader />
				<Filters
					status={status}
					endpointId={endpointId}
					endpoints={endpointsQuery.data?.endpoints ?? []}
					endpointsLoading={endpointsQuery.isPending}
					onStatusChange={(value) => {
						setStatus(value)
						setPage(1)
					}}
					onEndpointChange={(value) => {
						setEndpointId(value)
						setPage(1)
					}}
				/>
				<Card className="border-status-dead/20">
					<CardContent className="flex items-start gap-3 py-6">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<p className="text-[14px] font-medium text-foreground">Failed to load deliveries</p>
							<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
						</div>
					</CardContent>
				</Card>
			</div>
		)
	}

	const hasFilters = status !== 'ALL' || endpointId !== ''

	return (
		<div className="space-y-6">
			<PageHeader total={data.pagination.total} updating={updating} />

			<Filters
				status={status}
				endpointId={endpointId}
				endpoints={endpointsQuery.data?.endpoints ?? []}
				endpointsLoading={endpointsQuery.isPending}
				onStatusChange={(value) => {
					setStatus(value)
					setPage(1)
				}}
				onEndpointChange={(value) => {
					setEndpointId(value)
					setPage(1)
				}}
			/>

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-border pb-4">
					<div className="flex items-center justify-between gap-4">
						<div>
							<CardTitle>Deliveries</CardTitle>
							<CardDescription className="mt-1">
								Delivery attempts created for ingested events.
							</CardDescription>
						</div>
						<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{data.pagination.total.toLocaleString()} total
						</div>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					{data.deliveries.length === 0 ? (
						<div className="flex flex-col items-center justify-center px-6 py-14 text-center">
							<div className="mb-4 rounded-lg border border-border bg-surface-container p-3 text-muted-foreground">
								<Send className="size-5" />
							</div>
							<p className="text-[14px] font-medium text-foreground">
								{hasFilters ? 'No deliveries match these filters' : 'No deliveries found'}
							</p>
							<p className="mt-1 max-w-sm text-[13px] text-muted-foreground">
								{hasFilters
									? 'Try a different status or endpoint filter.'
									: 'Deliveries will appear here when events are ingested.'}
							</p>
						</div>
					) : (
						<Table>
							<TableHeader className="bg-surface-container/40">
								<TableRow className="hover:bg-transparent">
									<TableHead>Status</TableHead>
									<TableHead>Delivery ID</TableHead>
									<TableHead>Event</TableHead>
									<TableHead>Endpoint</TableHead>
									<TableHead>Attempts</TableHead>
									<TableHead>Last activity</TableHead>
									<TableHead className="w-12"></TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.deliveries.map((delivery) => (
									<TableRow
										key={delivery.id}
										className={cn('cursor-pointer', deliveryRowTint(delivery.status), updating && 'opacity-60')}
										onClick={() => navigate(`/deliveries/${delivery.id}`)}
									>
										<TableCell>
											<Badge variant={deliveryStatusVariant(delivery.status)}>
												<span className="size-1.5 rounded-full bg-current opacity-80" />
												{delivery.status}
											</Badge>
										</TableCell>
										<TableCell>
											<Link
												to={`/deliveries/${delivery.id}`}
												className="font-mono text-[12px] text-foreground underline-offset-4 hover:text-primary hover:underline"
												onClick={(e) => e.stopPropagation()}
											>
												{delivery.id}
											</Link>
										</TableCell>
										<TableCell>
											<div className="flex flex-col gap-0.5">
												<span className="font-mono text-[12px] text-foreground">{delivery.event.eventType}</span>
												<span className="font-mono text-[11px] text-muted-foreground">{delivery.event.id}</span>
											</div>
										</TableCell>
										<TableCell>
											<span className="block max-w-[260px] truncate font-mono text-[12px] text-muted-foreground" title={delivery.endpoint.url}>
												{delivery.endpoint.url}
											</span>
										</TableCell>
										<TableCell>
											<span className="font-mono text-[12px] tabular-nums text-foreground">{delivery.attemptCount}</span>
										</TableCell>
										<TableCell>
											<div className="flex flex-col">
												<span className="font-mono text-[12px] tabular-nums text-foreground">
													{formatDateTime(delivery.updatedAt)}
												</span>
												<span className="text-[11px] text-muted-foreground">
													{formatRelative(delivery.updatedAt)}
												</span>
											</div>
										</TableCell>
										<TableCell className="text-right">
											<Button
												variant="ghost"
												size="icon"
												asChild
												className="size-8 text-muted-foreground"
												onClick={(e) => e.stopPropagation()}
											>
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

					<div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3">
						<p className="font-mono text-[11px] text-muted-foreground tabular-nums">
							Page {data.pagination.page} of {Math.max(data.pagination.totalPages, 1)}
						</p>
						<div className="flex items-center gap-2">
							<Button
								variant="outline"
								size="sm"
								onClick={() => setPage((current) => current - 1)}
								disabled={page === 1 || isPlaceholderData}
							>
								Previous
							</Button>
							<Button
								variant="outline"
								size="sm"
								onClick={() => setPage((current) => current + 1)}
								disabled={page >= data.pagination.totalPages || isPlaceholderData}
							>
								Next
							</Button>
						</div>
					</div>
				</CardContent>
			</Card>
		</div>
	)
}

function PageHeader({ total, updating }: { total?: number; updating?: boolean }) {
	return (
		<div className="flex items-end justify-between gap-4">
			<div>
				<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Monitoring</p>
				<div className="flex items-center gap-3">
					<h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">Deliveries</h1>
					{updating ? (
						<span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-container px-2 py-1 font-mono text-[11px] text-muted-foreground">
							<Loader2 className="size-3 animate-spin text-primary" />
							Updating
						</span>
					) : null}
				</div>
				<p className="mt-1 text-[13px] text-muted-foreground">
					Inspect delivery status and outcomes across endpoints.
				</p>
			</div>
			{typeof total === 'number' ? (
				<div className="hidden rounded-md border border-border bg-surface-low px-3 py-2 sm:block">
					<p className="text-[11px] text-muted-foreground">Total deliveries</p>
					<p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-foreground">{total.toLocaleString()}</p>
				</div>
			) : null}
		</div>
	)
}

function Filters({
	status,
	endpointId,
	endpoints,
	endpointsLoading,
	onStatusChange,
	onEndpointChange,
}: {
	status: StatusFilter
	endpointId: string
	endpoints: Array<{ id: string; url: string }>
	endpointsLoading: boolean
	onStatusChange: (value: StatusFilter) => void
	onEndpointChange: (value: string) => void
}) {
	return (
		<div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
			<div className="space-y-2">
				<p className="font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Status</p>
				<div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-surface-low p-1">
					{STATUS_FILTERS.map((filter) => {
						const active = filter.value === status
						return (
							<button
								key={filter.value}
								type="button"
								aria-pressed={active}
								onClick={() => onStatusChange(filter.value)}
								className={cn(
									'rounded px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-100',
									active
										? 'bg-surface-high text-foreground'
										: 'text-muted-foreground hover:text-foreground'
								)}
							>
								{filter.label}
							</button>
						)
					})}
				</div>
			</div>

			<div className="space-y-2">
				<label htmlFor="endpoint-filter" className="font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">
					Endpoint
				</label>
				<select
					id="endpoint-filter"
					value={endpointId}
					onChange={(e) => onEndpointChange(e.target.value)}
					className="h-9 min-w-[260px] rounded-md border border-border bg-surface-low px-3 text-[13px] text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					<option value="">All endpoints</option>
					{endpointsLoading ? <option value="" disabled>Loading endpoints...</option> : null}
					{endpoints.map((endpoint) => (
						<option key={endpoint.id} value={endpoint.id}>
							{endpoint.url}
						</option>
					))}
				</select>
			</div>
		</div>
	)
}

export default DeliveriesPage
