import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readJson, withErrors } from "@/lib/http";
import { loadDocWithAccess, requireUser } from "@/lib/documents";
import { removeShare, updateShareRole } from "@/lib/sharing";
import { firstIssue } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string; userId: string }> };

const roleSchema = z.object({ role: z.enum(["VIEWER", "EDITOR"]) });

async function requireOwner(id: string) {
  const user = await requireUser();
  const { access } = await loadDocWithAccess(id, user.id);
  if (access !== "owner") throw new HttpError(403, "Only the owner can manage sharing");
}

/** Owner changes a collaborator's role. Body: { role } */
export async function PATCH(req: Request, { params }: Ctx) {
  return withErrors(async () => {
    const { id, userId } = await params;
    await requireOwner(id);

    const parsed = roleSchema.safeParse(await readJson(req));
    if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));

    await updateShareRole(id, userId, parsed.data.role);
    return NextResponse.json({ ok: true });
  });
}

/** Owner revokes a collaborator's access. */
export async function DELETE(_req: Request, { params }: Ctx) {
  return withErrors(async () => {
    const { id, userId } = await params;
    await requireOwner(id);
    await removeShare(id, userId);
    return new NextResponse(null, { status: 204 });
  });
}
