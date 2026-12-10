import { NextResponse } from "next/server";
import { HttpError, readJson, withErrors } from "@/lib/http";
import { loadDocWithAccess, requireUser } from "@/lib/documents";
import { checkShareRequest, createShare, listShares } from "@/lib/sharing";
import { firstIssue, shareSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/** Anyone with access can see who else has access. */
export async function GET(_req: Request, { params }: Ctx) {
  return withErrors(async () => {
    const { id } = await params;
    const user = await requireUser();
    await loadDocWithAccess(id, user.id);
    return NextResponse.json({ shares: await listShares(id) });
  });
}

/** Owner grants a user access. Body: { userId, role? } */
export async function POST(req: Request, { params }: Ctx) {
  return withErrors(async () => {
    const { id } = await params;
    const user = await requireUser();
    const { doc, access } = await loadDocWithAccess(id, user.id);

    const parsed = shareSchema.safeParse(await readJson(req));
    if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
    const { userId, role } = parsed.data;

    const denied = checkShareRequest({
      access,
      ownerId: doc.ownerId,
      targetUserId: userId,
      existingShareUserIds: doc.shares.map((s) => s.userId),
    });
    if (denied) throw denied;

    const share = await createShare(id, userId, role);
    return NextResponse.json({ share }, { status: 201 });
  });
}
