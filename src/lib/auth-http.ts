import { NextResponse } from "next/server";
import type { z } from "zod";
import { fieldErrors } from "./auth-validation";
import { HttpError, readJson } from "./http";
import { clientIp, rateLimit } from "./rate-limit";

/** Helpers shared by the /api/auth routes. Error responses: { error, fields? }. */

export function tooManyRequests(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: "Too many attempts. Please wait a few minutes and try again." },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

/** Applies each limit in order; returns a 429 response for the first one exceeded. */
export function checkLimits(req: Request, limits: { key: string; limit: number; windowMs: number }[]) {
  const ip = clientIp(req);
  for (const l of limits) {
    const result = rateLimit(`${l.key}:${ip}`, l.limit, l.windowMs);
    if (!result.ok) return tooManyRequests(result.retryAfterSeconds);
  }
  return null;
}

export function limitIdentity(key: string, limit: number, windowMs: number) {
  const result = rateLimit(key, limit, windowMs);
  return result.ok ? null : tooManyRequests(result.retryAfterSeconds);
}

/** Parses the JSON body with a zod schema; throws a 400 with per-field messages. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    const fields = fieldErrors(parsed.error);
    throw new FieldError(400, Object.values(fields)[0] ?? "Invalid input", fields);
  }
  return parsed.data;
}

export class FieldError extends HttpError {
  constructor(status: number, message: string, public fields: Record<string, string>) {
    super(status, message);
  }
}

export function fieldErrorResponse(e: unknown) {
  if (e instanceof FieldError) return NextResponse.json({ error: e.message, fields: e.fields }, { status: e.status });
  return null;
}

export const MINUTE = 60 * 1000;

/** Base URL for links in emails. APP_URL avoids trusting the Host header (link poisoning). */
export function appUrl(req: Request) {
  const configured = process.env.APP_URL?.replace(/\/+$/, "");
  return configured || new URL(req.url).origin;
}
