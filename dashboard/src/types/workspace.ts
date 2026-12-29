export type WorkspaceMembership = {
  id: string;
  role: string;
  createdAt: string;
};

export type Workspace = {
  id: string;
  name: string;
  createdAt: string;
  membership: WorkspaceMembership;
};

export type WorkspacesResponse = {
  workspaces: Workspace[];
};

export type CreateWorkspaceResponse = {
  workspace: {
    id: string;
    name: string;
    createdAt: string;
  };
  membership: WorkspaceMembership;
};
