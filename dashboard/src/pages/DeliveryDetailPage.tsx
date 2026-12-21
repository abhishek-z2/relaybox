import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { fetchDelivery, replayDelivery } from "../api/deliveries";

function DeliveryDetailPage() {
	const { deliveryId } = useParams();

	const { data, isPending, isError, error } = useQuery({
		queryKey: ["deliveries", deliveryId],
		queryFn: () => fetchDelivery(deliveryId!),
		enabled: Boolean(deliveryId),
	});

	const queryClient = useQueryClient()

	const replayMutation = useMutation({
		mutationFn: () => replayDelivery(deliveryId!),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: ['deliveries', deliveryId]
			})
			queryClient.invalidateQueries({
				queryKey: ["events", delivery?.eventId],
			});
		}
	})

	if (isPending) return <p>Loading delivery...</p>;

	if (isError) {
		return <p>Failed to load delivery: {error.message}</p>;
	}

	const delivery = data.delivery;


	return (
		<div className="space-y-8">
			<section>
				<Link to={`/events/${delivery.eventId}`}>
					← Back to event
				</Link>

				<h1 className="text-2xl font-semibold">
					Delivery details
				</h1>

				<dl className="mt-4 space-y-2">
					<div>
						<dt>Delivery ID</dt>
						<dd>{delivery.id}</dd>
					</div>

					<div>
						<dt>Status</dt>
						<dd>{delivery.status}</dd>
					</div>

					<div>
						<dt>Retry count</dt>
						<dd>{delivery.retryCount}</dd>
					</div>

					<div>
						<dt>Endpoint ID</dt>
						<dd>{delivery.endpointId}</dd>
					</div>

					<div>
						<dt>Next attempt</dt>
						<dd>
							{delivery.nextAttemptAt
								? new Date(delivery.nextAttemptAt).toLocaleString()
								: "—"}
						</dd>
					</div>
					{delivery.status === "DEAD" && (
						<div className="mt-6">
							<button
								onClick={() => replayMutation.mutate()}
								disabled={replayMutation.isPending}
								className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
							>
								{replayMutation.isPending ? "Replaying..." : "Replay delivery"}
							</button>

							{replayMutation.isError && (
								<p className="mt-2 text-sm text-red-600">
									Replay failed: {replayMutation.error.message}
								</p>
							)}

							{replayMutation.isSuccess && (
								<p className="mt-2 text-sm text-green-600">
									Delivery queued for replay.
								</p>
							)}
						</div>
					)}
				</dl>
			</section>
			<section>
				<h2 className="text-xl font-semibold">Attempt history</h2>

				{delivery.deliveryAttempts.length === 0 ? (
					<p>No attempts have been recorded yet.</p>
				) : (
					<div className="mt-4 space-y-4">
						{delivery.deliveryAttempts.map((attempt) => (
							<article
								key={attempt.id}
								className="rounded-lg border border-gray-200 p-4"
							>
								<div className="flex justify-between">
									<h3 className="font-medium">
										Attempt #{attempt.claimCount}
									</h3>
									<span>{attempt.outcome ?? "In progress"}</span>
								</div>

								<dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
									<div>
										<dt className="text-gray-500">HTTP status</dt>
										<dd>{attempt.httpStatus ?? "—"}</dd>
									</div>

									<div>
										<dt className="text-gray-500">Duration</dt>
										<dd>
											{attempt.durationMs !== null
												? `${attempt.durationMs} ms`
												: "—"}
										</dd>
									</div>

									<div>
										<dt className="text-gray-500">Created at</dt>
										<dd>{new Date(attempt.createdAt).toLocaleString()}</dd>
									</div>
								</dl>

								{attempt.error && (
									<p className="mt-3 text-sm text-red-600">
										{attempt.error}
									</p>
								)}
							</article>
						))}
					</div>
				)}
			</section>
		</div>
	);
}

export default DeliveryDetailPage;
