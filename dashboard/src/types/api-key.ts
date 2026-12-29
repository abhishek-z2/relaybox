export type ApiKey = {
  id: string;
  createdAt: string;
  revokedAt: string | null;
};

export type ApiKeysResponse = {
  apiKeys: ApiKey[];
};

export type CreateApiKeyResponse = {
  id: string;
  createdAt: string;
  apiKey: string;
};
