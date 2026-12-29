import { apiRequest } from './client'
import type { CreateEndpointResponse, Endpoint, EndpointsResponse } from '../types/endpoint'

export function fetchEndpoints(workspaceId: string) {
	return apiRequest<EndpointsResponse>('/api/endpoints', { workspaceId })
}

export function createEndpoint(workspaceId: string, url: string) {
	return apiRequest<CreateEndpointResponse>('/api/endpoints', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ url }),
		workspaceId,
	})
}

export function updateEndpoint(workspaceId: string, id: string, enabled: boolean) {
	return apiRequest<Endpoint>(`/api/endpoints/${id}`, {
		method: 'PATCH',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ enabled }),
		workspaceId,
	})
}
