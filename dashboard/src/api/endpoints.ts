import { apiRequest } from './client'
import type { EndpointsResponse } from '../types/endpoint'

export function fetchEndpoints() {
	return apiRequest<EndpointsResponse>('/api/endpoints')
}
