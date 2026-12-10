import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic route protection: requests for app pages without a session cookie go straight to
 * /login (with ?next= to come back). The real check — a valid, unexpired session in the
 * database — happens in every page and API route via getCurrentUser()/requireUser().
 */
const SESSION_COOKIE = "ajaia_session"; // keep in sync with src/lib/auth.ts
const PUBLIC = ["/login", "/signup", "/forgot-password", "/reset-password"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Pages only: API routes answer 401 themselves; static files and images are skipped.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
