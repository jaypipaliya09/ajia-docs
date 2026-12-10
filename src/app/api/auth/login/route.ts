import { NextResponse } from "next/server";
import { authenticate } from "@/lib/accounts";
import { startSession } from "@/lib/auth";
import { checkLimits, fieldErrorResponse, limitIdentity, MINUTE, parseBody } from "@/lib/auth-http";
import { loginSchema } from "@/lib/auth-validation";
import { withErrors } from "@/lib/http";

/** Same message for unknown accounts and wrong passwords, so login doesn't reveal who is registered. */
const INVALID = "Incorrect username/email or password";

export async function POST(req: Request) {
  const limited = checkLimits(req, [{ key: "login", limit: 30, windowMs: 15 * MINUTE }]);
  if (limited) return limited;

  return withErrors(async () => {
    try {
      const { identifier, password, remember } = await parseBody(req, loginSchema);
      // Also limit per account, so one IP-rotating attacker can't hammer a single login.
      const perAccount = limitIdentity(`login-id:${identifier.toLowerCase()}`, 10, 15 * MINUTE);
      if (perAccount) return perAccount;

      const user = await authenticate(identifier, password);
      if (!user) return NextResponse.json({ error: INVALID }, { status: 401 });

      await startSession(user.id, remember);
      return NextResponse.json({ ok: true });
    } catch (e) {
      const response = fieldErrorResponse(e);
      if (response) return response;
      throw e;
    }
  });
}
