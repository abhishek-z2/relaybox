import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useState } from 'react'
import { fetchEvents } from '../api/events'
import { useWorkspace } from '../context/workspace-context'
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
import { AlertCircle, ArrowUpRight, Inbox, Loader2 } from 'lucide-react'

function EventsPage() {
	const [page, setPage] = useState(1)
	const { activeWorkspace } = useWorkspace()
	const workspaceId = activeWorkspace!.id
	const {
		data,
		isPending,
		isError,
		error,
		isPlaceholderData,
	} = useQuery({
		queryKey: ['ws', workspaceId, 'events', page, 20],
		queryFn: () => fetchEvents(workspaceId, page, 20),
		placeholderData: keepPreviousData
	})

	if (isPending) {
		return (
			<div className="space-y-6">
				<PageHeader />
				<Card>
					<CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
						<Loader2 className="size-4 animate-spin text-primary" />
						<span className="text-[13px]">Loading events...</span>
					</CardContent>
				</Card>
			</div>
		)
	}

	if (isError) {
		return (
			<div className="space-y-6">
				<PageHeader />
				<Card className="border-status-dead/20">
					<CardContent className="flex items-start gap-3 py-6">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<p className="text-[14px] font-medium text-foreground">Failed to load events</p>
							<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
						</div>
					</CardContent>
				</Card>
			</div>
		)
	}

	if (data.events.length === 0) {
		return (
			<div className="space-y-6">
				<PageHeader />
				<Card>
					<CardContent className="flex flex-col items-center justify-center py-14 text-center">
						<div className="mb-4 rounded-lg border border-border bg-surface-container p-3 text-muted-foreground">
							<Inbox className="size-5" />
						</div>
						<p className="text-[14px] font-medium text-foreground">No events found</p>
						<p className="mt-1 max-w-sm text-[13px] text-muted-foreground">
							Ingested webhook events will appear here once your workspace receives them.
						</p>
					</CardContent>
				</Card>
			</div>
		)
	}

	return (
		<div className="space-y-6">
			<PageHeader total={data.pagination.total} />

			<Card className="overflow-hidden">
				<CardHeader className="border-b border-border pb-4">
					<div className="flex items-center justify-between gap-4">
						<div>
							<CardTitle>Recent events</CardTitle>
							<CardDescription className="mt-1">
								Ingested events across all endpoints.
							</CardDescription>
						</div>
						<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
							{data.pagination.total} total
						</div>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					<Table>
						<TableHeader className="bg-surface-container/40">
							<TableRow className="hover:bg-transparent">
								<TableHead>Event type</TableHead>
								<TableHead>Event ID</TableHead>
								<TableHead>Created</TableHead>
								<TableHead className="w-12"></TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{data.events.map((event) => (
								<TableRow key={event.id} className={isPlaceholderData ? 'opacity-60' : ''}>
									<TableCell>
										<span className="font-mono text-[12px] text-foreground">{event.eventType}</span>
									</TableCell>
									<TableCell>
										<Link
											to={`/events/${event.id}`}
											className="font-mono text-[12px] text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
										>
											{event.id}
										</Link>
									</TableCell>
									<TableCell>
										<div className="flex flex-col">
											<span className="font-mono text-[12px] text-foreground tabular-nums">
												{formatDateTime(event.createdAt)}
											</span>
											<span className="text-[11px] text-muted-foreground">
												{formatRelative(event.createdAt)}
											</span>
										</div>
									</TableCell>
									<TableCell className="text-right">
										<Button variant="ghost" size="icon" asChild className="size-8 text-muted-foreground">
											<Link to={`/events/${event.id}`} aria-label={`Inspect event ${event.id}`}>
												<ArrowUpRight className="size-4" />
											</Link>
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>

					<div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3">
						<p className="font-mono text-[11px] text-muted-foreground tabular-nums">
							Page {data.pagination.page} of {data.pagination.totalPages}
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

function PageHeader({ total }: { total?: number }) {
	return (
		<div className="flex items-end justify-between gap-4">
			<div>
				<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Monitoring</p>
				<h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">Events</h1>
				<p className="mt-1 text-[13px] text-muted-foreground">
					Inspect ingested webhook events and their delivery outcomes.
				</p>
			</div>
			{typeof total === 'number' ? (
				<div className="hidden rounded-md border border-border bg-surface-low px-3 py-2 sm:block">
					<p className="text-[11px] text-muted-foreground">Total events</p>
					<p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-foreground">{total.toLocaleString()}</p>
				</div>
			) : null}
		</div>
	)
}

export default EventsPage
