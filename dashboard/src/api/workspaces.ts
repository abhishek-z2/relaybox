import { apiRequest } from "./client";
import type { CreateWorkspaceResponse, WorkspacesResponse } from "../types/workspace";

export function fetchWorkspaces() {
  return apiRequest<WorkspacesResponse>("/api/workspaces");
}

export function createWorkspace(name: string) {
  return apiRequest<CreateWorkspaceResponse>("/api/workspaces", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name }),
  });
}
