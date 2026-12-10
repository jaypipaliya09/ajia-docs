import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { canEdit } from "@/lib/access";
import { HttpError, readJson, withErrors } from "@/lib/http";
import { loadDocWithAccess, requireUser } from "@/lib/documents";
import { firstIssue, updateDocSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
    return withErrors(async () => {
        const { id } = await params;
        const user = await requireUser();
        const { doc, access } = await loadDocWithAccess(id, user.id);
        return NextResponse.json({ document: doc, access });
    });
}

export async function PATCH(req: Request, { params }: Ctx) {
    return withErrors(async () => {
        const { id } = await params;
        const user = await requireUser();
        const { access } = await loadDocWithAccess(id, user.id);
        if (!canEdit(access)) throw new HttpError(403, "You have view-only access");

        const parsed = updateDocSchema.safeParse(await readJson(req));
        if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));

        const updated = await prisma.document.update({
            where: { id },
            data: parsed.data,
            select: { id: true, title: true, updatedAt: true },
        });
        return NextResponse.json({ document: updated });
    });
}

export async function DELETE(_req: Request, { params }: Ctx) {
    return withErrors(async () => {
        const { id } = await params;
        const user = await requireUser();
        const { access } = await loadDocWithAccess(id, user.id);
        if (access !== "owner") throw new HttpError(403, "Only the owner can delete");

        await prisma.document.delete({ where: { id } });
        return new NextResponse(null, { status: 204 });
    });
}