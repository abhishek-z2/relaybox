import { useParams, Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { fetchEvent } from '../api/events'

function EventDetailPage() {
	const { eventId } = useParams()

	const {
		data,
		isPending,
		isError,
		error,
	} = useQuery({
		queryKey: ['events', eventId],
		queryFn: () => fetchEvent(eventId!),
		enabled: Boolean(eventId),
	})

	if (isPending) {
		return <p>Loading event...</p>
	}

	if (isError) {
		return <p>Failed to load event: {error.message}</p>
	}

	const event = data.event

	return (
		<div className="space-y-8">
			{/* Event information */}
			<section>
				<h1 className="text-2xl font-bold">{event.eventType}</h1>

				<dl className="mt-4 grid gap-4 sm:grid-cols-2">
					<div>
						<dt className="text-sm text-gray-500">Event ID</dt>
						<dd className="mt-1 break-all font-mono text-sm">
							{event.id}
						</dd>
					</div>

					<div>
						<dt className="text-sm text-gray-500">Created at</dt>
						<dd className="mt-1">
							{new Date(event.createdAt).toLocaleString()}
						</dd>
					</div>

					<div>
						<dt className="text-sm text-gray-500">Idempotency key</dt>
						<dd className="mt-1 break-all">
							{event.idempotencyKey ?? 'Not provided'}
						</dd>
					</div>
				</dl>
			</section>

			<section>
				<h2 className="text-lg font-semibold">Payload</h2>

				<pre className="mt-3 overflow-x-auto rounded-lg bg-gray-900 p-4 text-sm text-gray-100">
					{JSON.stringify(event.payload, null, 2)}
				</pre>
			</section>
			<section>
				<h2 className="text-lg font-semibold">Deliveries</h2>

				{event.deliveries.length === 0 ? (
					<p className="mt-3 text-gray-500">
						No deliveries were created for this event.
					</p>
				) : (
					<div className="mt-3 overflow-x-auto">
						<table className="w-full text-left">
							<thead>
								<tr className="border-b text-sm text-gray-500">
									<th className="py-3">Delivery ID</th>
									<th className="py-3">Status</th>
									<th className="py-3">Retries</th>
									<th className="py-3">Next attempt</th>
								</tr>
							</thead>

							<tbody>
								{event.deliveries.map((delivery) => (
									<tr key={delivery.id} className="border-b">
										<td className="py-3">
											<Link
												to={`/deliveries/${delivery.id}`}
												className="text-blue-600 hover:underline"
											>
												{delivery.id}
											</Link>
										</td>

										<td className="py-3">
											{delivery.status}
										</td>

										<td className="py-3">
											{delivery.retryCount}
										</td>

										<td className="py-3 text-sm text-gray-500">
											{delivery.nextAttemptAt
												? new Date(delivery.nextAttemptAt).toLocaleString()
												: '—'}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</div>
	)
}

export default EventDetailPage

