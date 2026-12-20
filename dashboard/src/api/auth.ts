import { apiRequest } from "./client";

type AuthResponse = {
  ownerId: string;
};

export function validateApiKey() {
  return apiRequest<AuthResponse>("/api/auth/validate");
}
