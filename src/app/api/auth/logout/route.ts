import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth";
import { withErrors } from "@/lib/http";

export async function POST() {
  return withErrors(async () => {
    await endSession();
    return NextResponse.json({ ok: true });
  });
}
