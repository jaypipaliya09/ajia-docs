/**
 * Integration test of the auth API against the configured database: real route handlers,
 * real password hashing and sessions. Only the cookie jar (next/headers) and the email sender
 * are replaced.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type CookieOptions = { expires?: Date; httpOnly?: boolean; sameSite?: string; secure?: boolean };
const jar = new Map<string, { value: string; options?: CookieOptions }>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options?: CookieOptions) => jar.set(name, { value, options }),
    delete: (name: string) => jar.delete(name),
  }),
}));

const sentLinks: string[] = [];
vi.mock("@/lib/mail", () => ({
  sendPasswordResetEmail: async (_to: string, url: string) => {
    sentLinks.push(url);
  },
}));

const { prisma } = await import("@/lib/db");
const { getCurrentUser, SESSION_COOKIE } = await import("@/lib/auth");
const { resetRateLimits } = await import("@/lib/rate-limit");
const signup = await import("@/app/api/auth/signup/route");
const login = await import("@/app/api/auth/login/route");
const logout = await import("@/app/api/auth/logout/route");
const availability = await import("@/app/api/auth/availability/route");
const forgot = await import("@/app/api/auth/forgot-password/route");
const reset = await import("@/app/api/auth/reset-password/route");
const docRoute = await import("@/app/api/documents/[id]/route");

const run = Date.now().toString(36).slice(-6);
const USER = { username: `Jane_${run}`, email: `Jane.${run}@Example.test`, password: "Str0ng!pass" };
const post = (body: unknown, ip = "203.0.113.1") =>
  new Request("http://test/api", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });
const get = (qs: string) => new Request(`http://test/api?${qs}`);
const json = async (res: Response) => ({ status: res.status, body: await res.json() });

beforeEach(() => {
  resetRateLimits();
  jar.clear();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { contains: `.${run}@` } } });
  await prisma.$disconnect();
});

describe("sign up", () => {
  it("rejects invalid fields with per-field messages", async () => {
    const res = await json(await signup.POST(post({ username: "john@123", email: "john@gmail", password: "weak", confirmPassword: "nope" })));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["confirmPassword", "email", "password", "username"]);
    expect(res.body.fields.username).toBe("Use only letters, numbers and underscores");
  });

  it("rejects a password without a special character and mismatched confirmation", async () => {
    const res = await json(await signup.POST(post({ ...USER, password: "NoSpecial123", confirmPassword: "NoSpecial123" })));
    expect(res.body.fields.password).toBe("Add a special character");
    const mismatch = await json(await signup.POST(post({ ...USER, confirmPassword: "Str0ng!pasS" })));
    expect(mismatch.body.fields).toEqual({ confirmPassword: "Passwords don't match" });
  });

  it("creates the account with a hashed password and signs the user in", async () => {
    const res = await json(await signup.POST(post({ ...USER, confirmPassword: USER.password })));
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toMatch(/scrypt|passwordHash|Str0ng/);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: USER.email.toLowerCase() } });
    expect(stored.username).toBe(USER.username.toLowerCase());
    expect(stored.passwordHash).toMatch(/^scrypt\$/);
    expect(stored.passwordHash).not.toContain(USER.password);

    const cookie = jar.get(SESSION_COOKIE)!;
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax" });
    expect((await getCurrentUser())?.id).toBe(stored.id);
    // Only the hash of the session token is stored.
    expect(await prisma.session.count({ where: { tokenHash: cookie.value } })).toBe(0);
  });

  it("rejects a duplicate username or email (case-insensitive)", async () => {
    const dupUser = await json(
      await signup.POST(post({ ...USER, username: USER.username.toUpperCase(), email: `other.${run}@example.test`, confirmPassword: USER.password })),
    );
    expect(dupUser.status).toBe(409);
    expect(dupUser.body.fields).toEqual({ username: "This username is already taken" });

    const dupEmail = await json(await signup.POST(post({ ...USER, username: `other_${run}`, email: `  ${USER.email.toUpperCase()} `, confirmPassword: USER.password })));
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.fields).toEqual({ email: "An account with this email already exists" });
  });

  it("reports availability", async () => {
    expect((await json(await availability.GET(get(`username=${USER.username.toUpperCase()}`)))).body).toMatchObject({ available: false });
    expect((await json(await availability.GET(get(`username=free_${run}`)))).body).toEqual({ available: true });
    expect((await json(await availability.GET(get(`email=${encodeURIComponent(USER.email)}`)))).body).toMatchObject({ available: false });
    expect((await json(await availability.GET(get("username=bad name")))).body).toMatchObject({ available: false, error: "Username can't contain spaces" });
  });
});

describe("login and logout", () => {
  it("signs in with username or email, case-insensitively", async () => {
    expect((await login.POST(post({ identifier: USER.username.toUpperCase(), password: USER.password }))).status).toBe(200);
    expect(await getCurrentUser()).not.toBeNull();
    jar.clear();
    expect((await login.POST(post({ identifier: ` ${USER.email.toUpperCase()} `, password: USER.password }))).status).toBe(200);
    expect(await getCurrentUser()).not.toBeNull();
  });

  it("gives the same answer for a wrong password and an unknown account", async () => {
    const wrong = await json(await login.POST(post({ identifier: USER.username, password: "Wrong!pass1" })));
    const unknown = await json(await login.POST(post({ identifier: `nobody_${run}`, password: "Wrong!pass1" })));
    expect(wrong).toEqual({ status: 401, body: { error: "Incorrect username/email or password" } });
    expect(unknown).toEqual(wrong);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("requires both fields", async () => {
    const res = await json(await login.POST(post({ identifier: "   ", password: "" })));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["identifier", "password"]);
  });

  it("'remember me' sets a 30-day cookie; otherwise a browser-session cookie", async () => {
    await login.POST(post({ identifier: USER.username, password: USER.password, remember: true }));
    const days = (jar.get(SESSION_COOKIE)!.options!.expires!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    jar.clear();
    await login.POST(post({ identifier: USER.username, password: USER.password }));
    expect(jar.get(SESSION_COOKIE)!.options!.expires).toBeUndefined();
  });

  it("protects the API without a session and logs out server-side", async () => {
    const doc = await prisma.document.create({
      data: { title: "Private", owner: { connect: { email: USER.email.toLowerCase() } } },
    });
    expect((await docRoute.GET(new Request("http://test"), { params: Promise.resolve({ id: doc.id }) })).status).toBe(401);

    await login.POST(post({ identifier: USER.username, password: USER.password }));
    const token = jar.get(SESSION_COOKIE)!.value;
    expect((await docRoute.GET(new Request("http://test"), { params: Promise.resolve({ id: doc.id }) })).status).toBe(200);

    await logout.POST();
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    // The old token no longer works even if someone kept a copy of the cookie.
    jar.set(SESSION_COOKIE, { value: token });
    expect(await getCurrentUser()).toBeNull();
    expect((await docRoute.GET(new Request("http://test"), { params: Promise.resolve({ id: doc.id }) })).status).toBe(401);
  });

  it("rejects expired sessions", async () => {
    await login.POST(post({ identifier: USER.username, password: USER.password }));
    await prisma.session.updateMany({ where: { user: { email: USER.email.toLowerCase() } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getCurrentUser()).toBeNull();
  });

  it("rate-limits repeated failed logins for one account", async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await login.POST(post({ identifier: USER.username, password: "Wrong!pass1" }, `198.51.100.${i}`))).status;
    expect(last).toBe(429);
  });
});

describe("forgot and reset password", () => {
  it("answers the same for unknown emails and sends nothing", async () => {
    const before = sentLinks.length;
    const unknown = await json(await forgot.POST(post({ email: `nobody.${run}@example.test` })));
    const known = await json(await forgot.POST(post({ email: USER.email })));
    expect(unknown).toEqual(known);
    expect(sentLinks.length).toBe(before + 1);
    expect((await json(await forgot.POST(post({ email: "john@" })))).status).toBe(400);
  });

  it("resets the password once with the emailed token and ends old sessions", async () => {
    await login.POST(post({ identifier: USER.username, password: USER.password }));
    const oldSession = jar.get(SESSION_COOKIE)!.value;

    await forgot.POST(post({ email: USER.email }));
    const token = new URL(sentLinks.at(-1)!).searchParams.get("token")!;
    const newPassword = "N3w!password";

    const weak = await json(await reset.POST(post({ token, password: "weak", confirmPassword: "weak" })));
    expect(weak.status).toBe(400);

    const done = await reset.POST(post({ token, password: newPassword, confirmPassword: newPassword }));
    expect(done.status).toBe(200);
    const again = await json(await reset.POST(post({ token, password: newPassword, confirmPassword: newPassword })));
    expect(again.status).toBe(400);
    expect(again.body.error).toMatch(/invalid or has expired/);

    jar.set(SESSION_COOKIE, { value: oldSession });
    expect(await getCurrentUser()).toBeNull();
    expect((await login.POST(post({ identifier: USER.username, password: USER.password }))).status).toBe(401);
    expect((await login.POST(post({ identifier: USER.username, password: newPassword }))).status).toBe(200);
  });

  it("rejects an unknown or expired token", async () => {
    const fake = await json(await reset.POST(post({ token: "x".repeat(43), password: "N3w!password", confirmPassword: "N3w!password" })));
    expect(fake.status).toBe(400);

    await forgot.POST(post({ email: USER.email }));
    const token = new URL(sentLinks.at(-1)!).searchParams.get("token")!;
    await prisma.passwordResetToken.updateMany({ where: { usedAt: null, user: { email: USER.email.toLowerCase() } }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await reset.POST(post({ token, password: "N3w!password2", confirmPassword: "N3w!password2" }))).status).toBe(400);
  });
});
