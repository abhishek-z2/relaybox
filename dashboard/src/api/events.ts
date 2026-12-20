import { apiRequest } from "./client";
import type { EventsResponse } from "../types/event";

export function fetchEvents(page = 1, limit = 20) {
  return apiRequest<EventsResponse>(`/api/events?page=${page}&limit=${limit}`);
}
