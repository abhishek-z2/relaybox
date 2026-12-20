import { apiRequest } from "./client";
import type { EventsResponse, EventDetailResponse } from "../types/event";

export function fetchEvents(page = 1, limit = 20) {
  return apiRequest<EventsResponse>(`/api/events?page=${page}&limit=${limit}`);
}

export function fetchEvent(eventId: string) {
  return apiRequest<EventDetailResponse>(`/api/events/${eventId}`);
}
