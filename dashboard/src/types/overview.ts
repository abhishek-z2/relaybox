export type OverviewWindow = '1h' | '24h' | '7d' | '30d'

export type OverviewResponse = {
	window: OverviewWindow
	metrics: {
		events: {
			ingested: number
			eventTypes: number
		}
		deliveries: {
			successRate: number | null
			succeeded: number
			dead: number
			terminal: number
		}
	}
	queue: {
		pending: number
		inFlight: number
		dead: number
	}
	attentionRequired: Array<{
		deliveryId: string
		eventId: string
		eventType: string
		endpointId: string
		endpointUrl: string
		failure: {
			httpStatus: number | null
			error: string | null
		}
		attemptCount: number
		createdAt: string
	}>
	recentEvents: Array<{
		id: string
		eventType: string
		createdAt: string
		deliverySummary: {
			total: number
			pending: number
			inFlight: number
			succeeded: number
			dead: number
		}
	}>
}
