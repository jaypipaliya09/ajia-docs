import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { getAccess } from "./access";
import { getCurrentUser } from "./auth";
import { HttpError } from "./http";

export async function requireUser() {
    const user = await getCurrentUser();
    if (!user) throw new HttpError(401, "Please sign in");
    return user;
}

export async function loadDocWithAccess(id: string, userId: string) {
    const doc = await prisma.document.findUnique({
        where: { id },
        include: {
            owner: { select: { id: true, name: true, email: true } },
            shares: {
                include: { user: { select: { id: true, name: true, email: true } } },
                orderBy: { createdAt: "asc" },
            },
        },
    });
    if (!doc) throw new HttpError(404, "Document not found");

    const access = getAccess(userId, doc);
    if (!access) throw new HttpError(403, "You don't have access to this document");

    return { doc, access };
}

export async function listDocumentsForUser(userId: string) {
    const [owned, shared] = await Promise.all([
        prisma.document.findMany({
            where: { ownerId: userId },
            orderBy: { updatedAt: "desc" },
            select: { id: true, title: true, updatedAt: true, _count: { select: { shares: true } } },
        }),
        prisma.documentShare.findMany({
            where: { userId },
            orderBy: { document: { updatedAt: "desc" } },
            select: {
                role: true,
                document: {
                    select: { id: true, title: true, updatedAt: true, owner: { select: { name: true } } },
                },
            },
        }),
    ]);
    return { owned, shared };
}

export function createDocument(
    ownerId: string,
    title = "Untitled document",
    content = "",
    pageSettings?: Prisma.InputJsonValue,
) {
    return prisma.document.create({ data: { ownerId, title, content, pageSettings } });
}