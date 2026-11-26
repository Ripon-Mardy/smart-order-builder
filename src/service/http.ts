import { setServerTime } from "../features/cart/serverClock";

/**
 * One place that talks to the mock API: JSON in/out, records `serverTime`
 * from every response for the clock offset, and turns non-2xx into ApiError.
 */

/** A non-2xx response, with its parsed body (e.g. shortages on 409). */
export class ApiError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;

  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === "string" ? body.error : `Request failed (${status})`);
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

/** Fetch a JSON endpoint, keep the server clock in sync, throw ApiError on failure. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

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

/** A fresh idempotency key for one user intent (one Add, one Pay). */
export const newIdempotencyKey = () => crypto.randomUUID();
