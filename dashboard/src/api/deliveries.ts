import { apiRequest } from "./client";
import type { DeliveryDetailResponse } from "../types/delivery";

export function fetchDelivery(deliveryId: string) {
  return apiRequest<DeliveryDetailResponse>(`/api/deliveries/${deliveryId}`);
}

export function replayDelivery(deliveryId: string) {
  return apiRequest<{ message: string }>(
    `/api/deliveries/${deliveryId}/replay`,
    {
      method: "POST",
    },
  );
}
