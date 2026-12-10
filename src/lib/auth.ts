import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";

/**
 * Server-side sessions.
 * The browser gets a random 256-bit token in an HTTP-only cookie; the database stores only its
 * SHA-256 hash, so a database leak doesn't reveal usable session tokens. Logout deletes the row,
 * so the cookie stops working immediately everywhere it was copied.
 */

export const SESSION_COOKIE = "ajaia_session";

const DAY_MS = 24 * 60 * 60 * 1000;
/** "Remember me": persistent cookie for 30 days. Otherwise a browser-session cookie, valid 1 day max. */
export const REMEMBER_MS = 30 * DAY_MS;
export const SESSION_MS = DAY_MS;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

/** Creates a session row and returns the raw token (only ever sent to the client in the cookie). */
export async function issueSession(userId: string, ttlMs: number) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function startSession(userId: string, remember: boolean) {
  const { token, expiresAt } = await issueSession(userId, remember ? REMEMBER_MS : SESSION_MS);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    ...(remember ? { expires: expiresAt } : {}),
  });
}

/** Deletes the current session (server side) and clears the cookie. */
export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  store.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Cached per request. Never returns the password hash. */
export const getCurrentUser = cache(async () => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, user: { select: { id: true, name: true, email: true, username: true } } },
  });
  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    return null;
  }
  return session.user;
});
