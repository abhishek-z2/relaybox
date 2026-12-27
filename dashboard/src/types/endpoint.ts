export type Endpoint = {
  id: string;
  url: string;
  enabled: boolean;
  createdAt: string;
};

export type EndpointsResponse = {
  endpoints: Endpoint[];
};

export type CreateEndpointResponse = Endpoint & {
  signingSecret: string;
};
