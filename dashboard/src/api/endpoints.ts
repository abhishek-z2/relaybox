import { apiRequest } from './client'
import type { CreateEndpointResponse, Endpoint, EndpointsResponse } from '../types/endpoint'

export function fetchEndpoints() {
	return apiRequest<EndpointsResponse>('/api/endpoints')
}

export function createEndpoint(url: string) {
	return apiRequest<CreateEndpointResponse>('/api/endpoints', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ url }),
	})
}

export function updateEndpoint(id: string, enabled: boolean) {
	return apiRequest<Endpoint>(`/api/endpoints/${id}`, {
		method: 'PATCH',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ enabled }),
	})
}
