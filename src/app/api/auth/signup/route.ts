import { NextResponse } from "next/server";
import { createAccount } from "@/lib/accounts";
import { startSession } from "@/lib/auth";
import { checkLimits, FieldError, fieldErrorResponse, MINUTE, parseBody } from "@/lib/auth-http";
import { signupSchema } from "@/lib/auth-validation";
import { withErrors } from "@/lib/http";

export async function POST(req: Request) {
  const limited = checkLimits(req, [{ key: "signup", limit: 10, windowMs: 15 * MINUTE }]);
  if (limited) return limited;

  return withErrors(async () => {
    try {
      const data = await parseBody(req, signupSchema);
      const result = await createAccount(data);
      if (!result.ok) throw new FieldError(409, result.message, { [result.field]: result.message });
      await startSession(result.user.id, false);
      return NextResponse.json({ user: { id: result.user.id, username: data.username } }, { status: 201 });
    } catch (e) {
      const response = fieldErrorResponse(e);
      if (response) return response;
      throw e;
    }
  });
}
