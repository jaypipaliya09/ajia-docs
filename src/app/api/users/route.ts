import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/db";
import { withErrors } from "@/lib/http";
import { requireUser } from "@/lib/documents";

/** Lists other users so a document can be shared with them. */
export async function GET() {
  // Per-request data: stop prerendering here (outside withErrors, which would log the abort as an error).
  await connection();
  return withErrors(async () => {
    const user = await requireUser();
    const users = await prisma.user.findMany({
      where: { id: { not: user.id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    });
    return NextResponse.json({ users });
  });
}
