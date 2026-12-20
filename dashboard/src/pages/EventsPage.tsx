import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useState } from 'react'
import { fetchEvents } from '../api/events'

function EventsPage() {
	const [page, setPage] = useState(1)
	const {
		data,
		isPending,
		isError,
		error,
		isPlaceholderData,
	} = useQuery({
		queryKey: ['events', page, 20],
		queryFn: () => fetchEvents(page, 20),
		placeholderData: keepPreviousData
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
				<div className="mt-6 flex items-center justify-between">
					<button
						onClick={() => setPage((current) => current - 1)}
						disabled={page === 1 || isPlaceholderData}
						className="rounded border px-4 py-2 disabled:opacity-40"
					>
						Previous
					</button>

					<p className="text-sm text-gray-500">
						Page {data.pagination.page} of {data.pagination.totalPages}
					</p>

					<button
						onClick={() => setPage((current) => current + 1)}
						disabled={
							page >= data.pagination.totalPages || isPlaceholderData
						}
						className="rounded border px-4 py-2 disabled:opacity-40"
					>
						Next
					</button>
				</div>
			</div>
		</div>
	)
}

export default EventsPage
