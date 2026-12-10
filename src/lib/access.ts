import type { Role } from "@prisma/client";

export type AccessLevel = "owner" | Role;

export function getAccess(
  userId: string,
  doc: { ownerId: string; shares: { userId: string; role: Role }[] },
): AccessLevel | null {
  if (doc.ownerId === userId) return "owner";
  const share = doc.shares.find((s) => s.userId === userId);
  return share ? share.role : null;
}

export function canEdit(access: AccessLevel | null): boolean {
  return access === "owner" || access === "EDITOR";
}
