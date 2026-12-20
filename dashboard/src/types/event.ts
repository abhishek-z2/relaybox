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

export type EventDetail = Event & {
  //intersection type
  deliveries: {
    id: string;
    status: "PENDING" | "IN_FLIGHT" | "SUCCEEDED" | "DEAD";
    retryCount: number;
    nextAttemptAt: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
};

export type EventDetailResponse = {
  event: EventDetail;
};
