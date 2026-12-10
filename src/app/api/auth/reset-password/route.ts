import { NextResponse } from "next/server";
import { resetPassword } from "@/lib/accounts";
import { checkLimits, FieldError, fieldErrorResponse, MINUTE, parseBody } from "@/lib/auth-http";
import { resetPasswordSchema } from "@/lib/auth-validation";
import { withErrors } from "@/lib/http";

export async function POST(req: Request) {
  const limited = checkLimits(req, [{ key: "reset", limit: 10, windowMs: 15 * MINUTE }]);
  if (limited) return limited;

  return withErrors(async () => {
    try {
      const { token, password } = await parseBody(req, resetPasswordSchema);
      const ok = await resetPassword(token, password);
      if (!ok) throw new FieldError(400, "This reset link is invalid or has expired. Request a new one.", { token: "invalid" });
      return NextResponse.json({ ok: true });
    } catch (e) {
      const response = fieldErrorResponse(e);
      if (response) return response;
      throw e;
    }
  });
}
