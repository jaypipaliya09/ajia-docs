import { NextResponse } from "next/server";
import { HttpError, withErrors } from "@/lib/http";
import { createDocument, requireUser } from "@/lib/documents";
import { convertFileToHtml, titleFromFilename, validateImportFile } from "@/lib/import";
import { MAX_CONTENT } from "@/lib/validation";

/** Multipart upload (field "file") -> new document owned by the current user. */
export async function POST(req: Request) {
  return withErrors(async () => {
    const user = await requireUser();

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a file to import");

    const kind = validateImportFile(file.name, file.size);
    const html = await convertFileToHtml(kind, await file.arrayBuffer());
    if (html.length > MAX_CONTENT) throw new HttpError(413, "Imported document is too large");

    const doc = await createDocument(user.id, titleFromFilename(file.name), html);
    return NextResponse.json({ document: { id: doc.id, title: doc.title } }, { status: 201 });
  });
}
