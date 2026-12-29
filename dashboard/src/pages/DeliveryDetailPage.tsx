import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { fetchDelivery, replayDelivery } from "../api/deliveries";
import { useWorkspace } from "../context/workspace-context";
import { formatDateTime, formatRelative } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { AlertCircle, ArrowLeft, Loader2, RotateCcw } from "lucide-react";

function deliveryStatusVariant(status: string) {
	switch (status) {
		case "SUCCEEDED":
			return "succeeded";
		case "PENDING":
			return "pending";
		case "IN_FLIGHT":
			return "processing";
		case "DEAD":
			return "dead";
		default:
			return "default";
	}
}

function attemptVariant(outcome: string | null) {
	switch (outcome) {
		case "SUCCESS":
			return "succeeded";
		case "RETRYABLE_FAILURE":
			return "pending";
		case "PERMANENT_FAILURE":
		case "ABANDONED":
		case "STALE":
			return "dead";
		default:
			return "processing";
	}
}

function DeliveryDetailPage() {
	const { deliveryId } = useParams();
	const queryClient = useQueryClient();
	const { activeWorkspace } = useWorkspace();
	const workspaceId = activeWorkspace!.id;

	const { data, isPending, isError, error } = useQuery({
		queryKey: ["ws", workspaceId, "deliveries", deliveryId],
		queryFn: () => fetchDelivery(workspaceId, deliveryId!),
		enabled: Boolean(deliveryId),
	});

	const replayMutation = useMutation({
		mutationFn: () => replayDelivery(workspaceId, deliveryId!),
		onSuccess: () => {
			toast.success("Delivery queued for replay");
			queryClient.invalidateQueries({
				queryKey: ["ws", workspaceId, "deliveries"],
			});
			queryClient.invalidateQueries({
				queryKey: ["ws", workspaceId, "events"],
			});
		},
		onError: (err) => {
			toast.error(err instanceof Error ? err.message : "Replay failed");
		},
	});

	if (isPending) {
		return (
			<div className="space-y-6">
				<BackLink eventId={undefined} />
				<Card>
					<CardContent className="flex items-center gap-3 py-10 text-muted-foreground">
						<Loader2 className="size-4 animate-spin text-primary" />
						<span className="text-[13px]">Loading delivery...</span>
					</CardContent>
				</Card>
			</div>
		);
	}

	if (isError) {
		return (
			<div className="space-y-6">
				<BackLink eventId={undefined} />
				<Card className="border-status-dead/20">
					<CardContent className="flex items-start gap-3 py-6">
						<div className="mt-0.5 rounded-md bg-status-dead-bg p-2 text-status-dead">
							<AlertCircle className="size-4" />
						</div>
						<div>
							<p className="text-[14px] font-medium text-foreground">Failed to load delivery</p>
							<p className="mt-1 text-[13px] text-muted-foreground">{error.message}</p>
						</div>
					</CardContent>
				</Card>
			</div>
		);
	}

	const delivery = data.delivery;

	return (
		<div className="space-y-6">
			<div className="space-y-4">
				<BackLink eventId={delivery.eventId} />
				<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
					<div>
						<p className="mb-2 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">Delivery detail</p>
						<div className="flex flex-wrap items-center gap-3">
							<h1 className="font-mono text-[24px] font-semibold tracking-[-0.01em] text-foreground">{delivery.id}</h1>
							<Badge variant={deliveryStatusVariant(delivery.status)}>
								<span className="size-1.5 rounded-full bg-current opacity-80" />
								{delivery.status}
							</Badge>
						</div>
						<p className="mt-2 text-[13px] text-muted-foreground">
							Endpoint <span className="font-mono text-[12px] text-foreground">{delivery.endpointId}</span>
						</p>
					</div>

					{delivery.status === "DEAD" && (
						<div className="flex flex-col items-start gap-2 lg:items-end">
							<Button
								onClick={() => replayMutation.mutate()}
								disabled={replayMutation.isPending}
							>
								{replayMutation.isPending ? (
									<Loader2 className="size-4 animate-spin" />
								) : (
									<RotateCcw className="size-4" />
								)}
								{replayMutation.isPending ? "Replaying..." : "Replay delivery"}
							</Button>
							<p className="text-[12px] text-muted-foreground">Queues a new delivery attempt.</p>
						</div>
					)}
				</div>
			</div>

			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
				<InfoCard label="Delivery status" value={delivery.status} badge={deliveryStatusVariant(delivery.status)} />
				<InfoCard label="Retry count" value={String(delivery.retryCount)} mono />
				<InfoCard label="Next attempt" value={formatDateTime(delivery.nextAttemptAt)} mono />
				<InfoCard label="Last updated" value={formatRelative(delivery.updatedAt)} detail={formatDateTime(delivery.updatedAt)} />
			</div>

			<div className="grid gap-4 lg:grid-cols-3">
				<Card className="lg:col-span-1">
					<CardHeader>
						<CardTitle>Delivery metadata</CardTitle>
						<CardDescription>Current queue and claim state.</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<Meta label="Delivery ID" value={delivery.id} mono />
						<Meta label="Event ID" value={delivery.eventId} mono link={`/events/${delivery.eventId}`} />
						<Meta label="Endpoint ID" value={delivery.endpointId} mono />
						<Meta label="Claim count" value={String(delivery.claimCount)} mono />
						<Meta label="Created at" value={formatDateTime(delivery.createdAt)} mono />
						<Meta label="Locked until" value={formatDateTime(delivery.lockedUntil)} mono />
					</CardContent>
				</Card>

				<Card className="overflow-hidden lg:col-span-2">
					<CardHeader className="border-b border-border pb-4">
						<div className="flex items-center justify-between gap-4">
							<div>
								<CardTitle>Attempt history</CardTitle>
								<CardDescription>Recorded delivery attempts in order.</CardDescription>
							</div>
							<div className="rounded-md border border-border bg-surface-container px-2.5 py-1 font-mono text-[11px] text-muted-foreground tabular-nums">
								{delivery.deliveryAttempts.length} attempts
							</div>
						</div>
					</CardHeader>
					<CardContent className="p-0">
						{delivery.deliveryAttempts.length === 0 ? (
							<div className="px-5 py-10 text-center">
								<p className="text-[14px] font-medium text-foreground">No attempts yet</p>
								<p className="mt-1 text-[13px] text-muted-foreground">No attempts have been recorded for this delivery.</p>
							</div>
						) : (
							<Table>
								<TableHeader className="bg-surface-container/40">
									<TableRow className="hover:bg-transparent">
										<TableHead>Attempt</TableHead>
										<TableHead>Outcome</TableHead>
										<TableHead>HTTP</TableHead>
										<TableHead>Duration</TableHead>
										<TableHead>Created</TableHead>
										<TableHead>Error</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{delivery.deliveryAttempts.map((attempt) => (
										<TableRow key={attempt.id}>
											<TableCell>
												<span className="font-mono text-[12px] tabular-nums text-foreground">#{attempt.claimCount}</span>
											</TableCell>
											<TableCell>
												<Badge variant={attemptVariant(attempt.outcome)}>
													<span className="size-1.5 rounded-full bg-current opacity-80" />
													{attempt.outcome ?? "IN_PROGRESS"}
												</Badge>
											</TableCell>
											<TableCell>
												<span className="font-mono text-[12px] tabular-nums text-muted-foreground">
													{attempt.httpStatus ?? "—"}
												</span>
											</TableCell>
											<TableCell>
												<span className="font-mono text-[12px] tabular-nums text-muted-foreground">
													{attempt.durationMs !== null ? `${attempt.durationMs} ms` : "—"}
												</span>
											</TableCell>
											<TableCell>
												<div className="flex flex-col">
													<span className="font-mono text-[12px] tabular-nums text-foreground">{formatDateTime(attempt.createdAt)}</span>
													<span className="text-[11px] text-muted-foreground">{formatRelative(attempt.createdAt)}</span>
												</div>
											</TableCell>
											<TableCell className="max-w-[280px]">
												{attempt.error ? (
													<p className="truncate font-mono text-[11px] text-status-dead-fg" title={attempt.error}>
														{attempt.error}
													</p>
												) : (
													<span className="font-mono text-[12px] text-muted-foreground">—</span>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

function InfoCard({
	label,
	value,
	detail,
	mono,
	badge,
}: {
	label: string;
	value: string;
	detail?: string;
	mono?: boolean;
	badge?: "succeeded" | "pending" | "processing" | "dead" | "default";
}) {
	return (
		<Card>
			<CardContent className="p-4">
				<p className="text-[11px] font-medium tracking-[0.02em] text-muted-foreground uppercase">{label}</p>
				<div className="mt-2 flex items-center gap-2">
					{badge ? (
						<Badge variant={badge}>
							<span className="size-1.5 rounded-full bg-current opacity-80" />
							{value}
						</Badge>
					) : (
						<p className={mono ? "font-mono text-[16px] font-semibold tabular-nums text-foreground" : "text-[16px] font-semibold text-foreground"}>
							{value}
						</p>
					)}
				</div>
				{detail ? <p className="mt-1 font-mono text-[11px] text-muted-foreground">{detail}</p> : null}
			</CardContent>
		</Card>
	);
}

function Meta({
	label,
	value,
	mono,
	link,
}: {
	label: string;
	value: string;
	mono?: boolean;
	link?: string;
}) {
	const content = link ? (
		<Link to={link} className="underline-offset-4 hover:text-primary hover:underline">
			{value}
		</Link>
	) : (
		value
	);
	return (
		<div>
			<dt className="text-[11px] font-medium tracking-[0.02em] text-muted-foreground uppercase">{label}</dt>
			<dd className={mono ? "mt-1 break-all font-mono text-[12px] text-foreground" : "mt-1 text-[13px] text-foreground"}>
				{content}
			</dd>
		</div>
	);
}

function BackLink({ eventId }: { eventId: string | undefined }) {
	return (
		<Button variant="ghost" size="sm" asChild className="-ml-2 w-fit text-muted-foreground">
			<Link to={eventId ? `/events/${eventId}` : "/events"}>
				<ArrowLeft className="size-4" />
				{eventId ? "Back to event" : "Back to events"}
			</Link>
		</Button>
	);
}

export default DeliveryDetailPage;
