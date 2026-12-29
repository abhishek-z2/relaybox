import { createContext, useContext } from "react";
import type { Workspace } from "../types/workspace";

export const ACTIVE_WORKSPACE_STORAGE_KEY = "relaybox_active_workspace_id";

export type WorkspaceContextValue = {
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  refetchWorkspaces: () => Promise<unknown>;
  selectWorkspace: (id: string) => void;
};

export const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return ctx;
}
