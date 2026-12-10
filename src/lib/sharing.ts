import { Prisma, type Role } from "@prisma/client";
import { prisma } from "./db";
import type { AccessLevel } from "./access";
import { HttpError } from "./http";

type ShareCheckInput = {
  access: AccessLevel;
  ownerId: string;
  targetUserId: string;
  existingShareUserIds: string[];
};

/** Business rules for granting access. Pure, so it is unit-tested without a database. */
export function checkShareRequest({ access, ownerId, targetUserId, existingShareUserIds }: ShareCheckInput) {
  if (access !== "owner") return new HttpError(403, "Only the owner can share this document");
  if (targetUserId === ownerId) return new HttpError(400, "You already own this document");
  if (existingShareUserIds.includes(targetUserId)) {
    return new HttpError(409, "This user already has access");
  }
  return null;
}

const shareSelect = {
  role: true,
  user: { select: { id: true, name: true, email: true } },
} as const;

export async function createShare(documentId: string, userId: string, role: Role) {
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!target) throw new HttpError(404, "User not found");

  try {
    return await prisma.documentShare.create({
      data: { documentId, userId, role },
      select: shareSelect,
    });
  } catch (e) {
    // Unique (documentId, userId) is the real guard against concurrent duplicate shares.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new HttpError(409, "This user already has access");
    }
    throw e;
  }
}

export async function updateShareRole(documentId: string, userId: string, role: Role) {
  const result = await prisma.documentShare.updateMany({ where: { documentId, userId }, data: { role } });
  if (result.count === 0) throw new HttpError(404, "This user does not have access");
}

export async function removeShare(documentId: string, userId: string) {
  const result = await prisma.documentShare.deleteMany({ where: { documentId, userId } });
  if (result.count === 0) throw new HttpError(404, "This user does not have access");
}

export function listShares(documentId: string) {
  return prisma.documentShare.findMany({
    where: { documentId },
    orderBy: { createdAt: "asc" },
    select: shareSelect,
  });
}
