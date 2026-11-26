import { setServerTime } from "../features/cart/serverClock";

export class ApiError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;

  constructor(status: number, body: Record<string, unknown>) {
    super(
      typeof body.error === "string"
        ? body.error
        : `Request failed (${status})`,
    );
    this.status = status;
    this.body = body;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.idempotencyKey)
    headers["Idempotency-Key"] = options.idempotencyKey;

  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const body = (await response.json()) as Record<string, unknown>;
  if (typeof body.serverTime === "number") setServerTime(body.serverTime);
  if (!response.ok) throw new ApiError(response.status, body);
  return body as T;
}

export const newIdempotencyKey = () => crypto.randomUUID();
