import { apiRequest } from './client'
import type { ApiKeysResponse, CreateApiKeyResponse } from '../types/api-key'

export function fetchApiKeys(workspaceId: string) {
	return apiRequest<ApiKeysResponse>('/api/api-keys', { workspaceId })
}

export function createApiKey(workspaceId: string) {
	return apiRequest<CreateApiKeyResponse>('/api/api-keys', {
		method: 'POST',
		workspaceId,
	})
}

export function revokeApiKey(workspaceId: string, id: string) {
	return apiRequest<void>(`/api/api-keys/${id}`, {
		method: 'DELETE',
		workspaceId,
	})
}
