import { NextResponse } from "next/server";
import { createPasswordReset } from "@/lib/accounts";
import { appUrl, checkLimits, fieldErrorResponse, limitIdentity, MINUTE, parseBody } from "@/lib/auth-http";
import { forgotPasswordSchema } from "@/lib/auth-validation";
import { withErrors } from "@/lib/http";
import { sendPasswordResetEmail } from "@/lib/mail";

/** Always answers the same way, whether or not the email is registered. */
const SENT = "If an account exists for that email, we've sent a link to reset the password. It expires in 1 hour.";

export async function POST(req: Request) {
  const limited = checkLimits(req, [{ key: "forgot", limit: 5, windowMs: 15 * MINUTE }]);
  if (limited) return limited;

  return withErrors(async () => {
    try {
      const { email } = await parseBody(req, forgotPasswordSchema);
      const perEmail = limitIdentity(`forgot-email:${email}`, 3, 15 * MINUTE);
      if (perEmail) return perEmail;

      const token = await createPasswordReset(email);
      if (token) await sendPasswordResetEmail(email, `${appUrl(req)}/reset-password?token=${encodeURIComponent(token)}`);
      return NextResponse.json({ message: SENT });
    } catch (e) {
      const response = fieldErrorResponse(e);
      if (response) return response;
      throw e;
    }
  });
}
