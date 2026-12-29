import { apiRequest } from "./client";
import type { DeliveriesResponse, DeliveryDetailResponse, DeliveryStatus } from "../types/delivery";

export type DeliveriesQuery = {
  page?: number;
  limit?: number;
  status?: DeliveryStatus;
  endpointId?: string;
};

export function fetchDeliveries(
  workspaceId: string,
  { page = 1, limit = 25, status, endpointId }: DeliveriesQuery = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  if (status) params.set("status", status);
  if (endpointId) params.set("endpointId", endpointId);

  return apiRequest<DeliveriesResponse>(`/api/deliveries?${params.toString()}`, {
    workspaceId,
  });
}

export function fetchDelivery(workspaceId: string, deliveryId: string) {
  return apiRequest<DeliveryDetailResponse>(`/api/deliveries/${deliveryId}`, {
    workspaceId,
  });
}

export function replayDelivery(workspaceId: string, deliveryId: string) {
  return apiRequest<{ message: string }>(
    `/api/deliveries/${deliveryId}/replay`,
    {
      method: "POST",
      workspaceId,
    },
  );
}
