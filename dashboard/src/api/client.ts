export class ApiError extends Error {
  public status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const apiKey = sessionStorage.getItem("relaybox_api_key");
  if (!apiKey) {
    throw new ApiError(401, "API key is missing");
  }
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);
  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.error ?? `Request failed with status ${response.status}`,
    );
  }
  return data as T;
}
