export type Event = {
  id: string;
  ownerId: string;
  eventType: string;
  payload: unknown;
  createdAt: string;
  idempotencyKey: string | null;
};

export type EventsResponse = {
  events: Event[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
