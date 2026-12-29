import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchWorkspaces } from "../../api/workspaces";
import { authClient } from "../../lib/auth-client";
import { ACTIVE_WORKSPACE_STORAGE_KEY, WorkspaceContext } from "../../context/workspace-context";

function readStoredWorkspaceId() {
  return localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { data: session } = authClient.useSession();
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(readStoredWorkspaceId);

  const {
    data,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["workspaces"],
    queryFn: fetchWorkspaces,
    enabled: Boolean(session?.user),
    retry: false,
  });

  const workspaces = data?.workspaces ?? [];
  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === selectedWorkspaceId) ??
    workspaces[0] ??
    null;

  useEffect(() => {
    if (!activeWorkspace) return;
    if (readStoredWorkspaceId() !== activeWorkspace.id) {
      localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, activeWorkspace.id);
    }
  }, [activeWorkspace]);

  function selectWorkspace(id: string) {
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, id);
    setSelectedWorkspaceId(id);
  }

  return (
    <WorkspaceContext.Provider
      value={{
        workspaces,
        activeWorkspace,
        isPending,
        isError,
        error: error instanceof Error ? error : null,
        refetchWorkspaces: refetch,
        selectWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}
