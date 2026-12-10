import { NextResponse } from "next/server";
import { withErrors } from "@/lib/http";
import { createDocument, loadDocWithAccess, requireUser } from "@/lib/documents";
import { MAX_TITLE } from "@/lib/validation";

/** "Make a copy": anyone who can read a document gets their own private copy of it. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withErrors(async () => {
    const { id } = await params;
    const user = await requireUser();
    const { doc } = await loadDocWithAccess(id, user.id);

    const copy = await createDocument(
      user.id,
      `Copy of ${doc.title}`.slice(0, MAX_TITLE),
      doc.content,
      doc.pageSettings ?? undefined,
    );
    return NextResponse.json({ document: { id: copy.id, title: copy.title } }, { status: 201 });
  });
}
