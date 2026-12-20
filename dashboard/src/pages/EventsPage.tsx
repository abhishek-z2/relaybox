import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'

import { fetchEvents } from '../api/events'

function EventsPage() {
	const {
		data,
		isPending,
		isError,
		error,
	} = useQuery({
		queryKey: ['events', 1, 20],
		queryFn: () => fetchEvents(1, 20),
	})

	if (isPending) {
		return <p>Loading events...</p>
	}

	if (isError) {
		return <p>Failed to load events: {error.message}</p>
	}

	if (data.events.length === 0) {
		return (
			<div>
				<h1 className="text-2xl font-bold">Events</h1>
				<p className="mt-4 text-gray-500">No events found.</p>
			</div>
		)
	}

	return (
		<div>
			<h1 className="text-2xl font-bold">Events</h1>

			<div className="mt-6 overflow-x-auto">
				<table className="w-full text-left">
					<thead>
						<tr className="border-b text-sm text-gray-500">
							<th className="py-3">Event type</th>
							<th className="py-3">Event ID</th>
							<th className="py-3">Created at</th>
						</tr>
					</thead>

					<tbody>
						{data.events.map((event) => (
							<tr key={event.id} className="border-b">
								<td className="py-3 font-medium">
									{event.eventType}
								</td>

								<td className="py-3">
									<Link
										to={`/events/${event.id}`}
										className="text-blue-600 hover:underline"
									>
										{event.id}
									</Link>
								</td>

								<td className="py-3 text-sm text-gray-500">
									{new Date(event.createdAt).toLocaleString()}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	)
}

export default EventsPage
