import { apiRequest } from "./client";
import type { EventsResponse, EventDetailResponse } from "../types/event";

export function fetchEvents(workspaceId: string, page = 1, limit = 20) {
  return apiRequest<EventsResponse>(`/api/events?page=${page}&limit=${limit}`, {
    workspaceId,
  });
}

export function fetchEvent(workspaceId: string, eventId: string) {
  return apiRequest<EventDetailResponse>(`/api/events/${eventId}`, {
    workspaceId,
  });
}
