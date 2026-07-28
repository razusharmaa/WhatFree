// ---------------------------------------------------------------------------
// One typed fetch helper for the whole client.
//
// Before this, every component hand-rolled the same block: fetch, .json(),
// maybe check `d.error`, maybe set an error state, maybe forget. The
// inconsistency was the bug — some callers treated a 403 as an empty list, and
// a failed request often looked identical to "no data yet".
//
// Here a non-OK response or an { error } payload always throws, carrying the
// server's own message. TanStack Query then owns retry, caching and the
// loading/error state that used to be three useState calls per component.
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body && typeof body.error === "string" && body.error) return body.error;
  } catch {
    /* not JSON — fall through to the status text */
  }
  if (res.status === 401) return "Your session expired — sign in again.";
  if (res.status === 403) return "You don't have permission to do that.";
  if (res.status === 429) return "Too many requests — wait a moment and retry.";
  return res.statusText || `Request failed (${res.status})`;
}

/** GET JSON. Throws ApiError on failure. */
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  const body = await res.json();
  // Some routes answer 200 with { error } — treat that as a failure too.
  if (body && typeof body === "object" && typeof body.error === "string" && body.error) {
    throw new ApiError(body.error, 200);
  }
  return body as T;
}

type Method = "POST" | "PATCH" | "PUT" | "DELETE";

/** Send JSON. Throws ApiError carrying the server's validation message. */
export async function apiSend<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(await readError(res), res.status);
  const parsed = await res.json().catch(() => ({}));
  if (parsed && typeof parsed === "object" && typeof parsed.error === "string" && parsed.error) {
    throw new ApiError(parsed.error, res.status);
  }
  return parsed as T;
}

export const apiPost = <T>(path: string, body?: unknown) => apiSend<T>("POST", path, body);
export const apiPatch = <T>(path: string, body?: unknown) => apiSend<T>("PATCH", path, body);
export const apiDelete = <T>(path: string, body?: unknown) => apiSend<T>("DELETE", path, body);

/** Build a query string, dropping empty values so keys stay stable for caching. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
