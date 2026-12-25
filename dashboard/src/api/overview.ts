import { apiRequest } from './client'
import type { OverviewResponse, OverviewWindow } from '../types/overview'

export function fetchOverview(window: OverviewWindow) {
	return apiRequest<OverviewResponse>(`/api/dashboard/overview?window=${window}`)
}
