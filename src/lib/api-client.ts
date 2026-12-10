/** Error from an API route: HTTP status plus optional per-field messages (`{ error, fields }`). */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Browser-side fetch wrapper: parses JSON and turns `{ error }` responses into thrown Errors. */
export async function apiFetch<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;

  const data = (await res.json().catch(() => null)) as (T & { error?: string; fields?: Record<string, string> }) | null;
  if (!res.ok) {
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status, data?.fields ?? {});
  }
  return data as T;
}

export function jsonBody(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}
