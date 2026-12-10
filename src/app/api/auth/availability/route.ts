import { NextResponse } from "next/server";
import { isEmailTaken, isUsernameTaken } from "@/lib/accounts";
import { checkLimits, MINUTE } from "@/lib/auth-http";
import { emailSchema, usernameSchema } from "@/lib/auth-validation";
import { withErrors } from "@/lib/http";

/** GET ?username=… or ?email=… -> { available, error? }. Used by the sign-up form. */
export async function GET(req: Request) {
  const limited = checkLimits(req, [{ key: "availability", limit: 60, windowMs: MINUTE }]);
  if (limited) return limited;

  return withErrors(async () => {
    const params = new URL(req.url).searchParams;
    const username = params.get("username");
    const email = params.get("email");

    if (username !== null) {
      const parsed = usernameSchema.safeParse(username);
      if (!parsed.success) return NextResponse.json({ available: false, error: parsed.error.issues[0].message });
      const taken = await isUsernameTaken(parsed.data);
      return NextResponse.json({ available: !taken, ...(taken ? { error: "This username is already taken" } : {}) });
    }
    if (email !== null) {
      const parsed = emailSchema.safeParse(email);
      if (!parsed.success) return NextResponse.json({ available: false, error: parsed.error.issues[0].message });
      const taken = await isEmailTaken(parsed.data);
      return NextResponse.json({ available: !taken, ...(taken ? { error: "An account with this email already exists" } : {}) });
    }
    return NextResponse.json({ error: "Provide a username or email" }, { status: 400 });
  });
}
