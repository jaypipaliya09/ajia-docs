import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { hashToken, newToken } from "./auth";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import { normalizeEmail, normalizeUsername } from "./auth-validation";

/** Account operations used by the /api/auth routes. Inputs are already validated by zod. */

export const RESET_TOKEN_MS = 60 * 60 * 1000; // 1 hour

export async function isUsernameTaken(username: string) {
  return (await prisma.user.count({ where: { username: normalizeUsername(username) } })) > 0;
}

export async function isEmailTaken(email: string) {
  return (await prisma.user.count({ where: { email: normalizeEmail(email) } })) > 0;
}

export type SignupResult =
  | { ok: true; user: { id: string } }
  | { ok: false; field: "username" | "email"; message: string };

export async function createAccount(input: { username: string; email: string; password: string }): Promise<SignupResult> {
  const username = normalizeUsername(input.username);
  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await prisma.user.create({
      data: { username, email, name: username, passwordHash },
      select: { id: true },
    });
    return { ok: true, user };
  } catch (e) {
    // The unique indexes are the real guard (two sign-ups racing for the same name).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = String((e.meta?.target as string[] | string | undefined) ?? "");
      return target.includes("email")
        ? { ok: false, field: "email", message: "An account with this email already exists" }
        : { ok: false, field: "username", message: "This username is already taken" };
    }
    throw e;
  }
}

/**
 * Checks credentials. Returns the user id, or null for any failure (unknown user, wrong password,
 * no password set) so callers can't tell which part was wrong.
 */
export async function authenticate(identifier: string, password: string): Promise<{ id: string } | null> {
  const key = identifier.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: key.includes("@") ? { email: key } : { username: key },
    select: { id: true, passwordHash: true },
  });
  if (!user?.passwordHash) {
    await verifyAgainstDummy(password);
    return null;
  }
  return (await verifyPassword(password, user.passwordHash)) ? { id: user.id } : null;
}

/** Creates a reset token for the email if an account exists. Returns the raw token (to email) or null. */
export async function createPasswordReset(email: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) }, select: { id: true } });
  if (!user) return null;
  const token = newToken();
  await prisma.$transaction([
    // Only the newest link works.
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TOKEN_MS) },
    }),
  ]);
  return token;
}

export async function isResetTokenValid(token: string) {
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { expiresAt: true, usedAt: true } });
  return !!row && !row.usedAt && row.expiresAt > new Date();
}

/**
 * Sets a new password with a one-time token. Marks the token used and signs the user out of
 * every existing session. Returns false if the token is unknown, used or expired.
 */
export async function resetPassword(token: string, password: string): Promise<boolean> {
  const tokenHash = hashToken(token);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    // Atomically claim the token so it can't be used twice.
    const claimed = await tx.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) return false;
    const row = await tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash }, select: { userId: true } });
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } });
    return true;
  });
}
