import { describe, expect, it } from "vitest";
import {
  emailSchema,
  loginSchema,
  newPasswordSchema,
  passwordStrength,
  safeNextPath,
  signupSchema,
  usernameSchema,
} from "@/lib/auth-validation";
import { hashPassword, verifyPassword } from "@/lib/password";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe("username rules", () => {
  it.each(["john123", "john_doe", "john", "abc", "a".repeat(20)])("accepts %s", (v) => expect(ok(usernameSchema, v)).toBe(true));
  it.each(["john@123", "john 123", "jo", "a".repeat(21), "", "   ", "jöhn", "john-doe"])("rejects %j", (v) =>
    expect(ok(usernameSchema, v)).toBe(false),
  );
  it("normalises to lowercase and gives clear messages", () => {
    expect(usernameSchema.parse("  John_Doe ")).toBe("john_doe");
    expect(usernameSchema.safeParse("john 123").error?.issues[0].message).toBe("Username can't contain spaces");
    expect(usernameSchema.safeParse("john@123").error?.issues[0].message).toBe("Use only letters, numbers and underscores");
  });
});

describe("email rules", () => {
  it.each(["john@gmail.com", "jane123@outlook.com", "a.b+tag@sub.example.co"])("accepts %s", (v) => expect(ok(emailSchema, v)).toBe(true));
  it.each(["john@gmail", "john@", "john.com", "", "jo hn@example.com", "@example.com"])("rejects %j", (v) =>
    expect(ok(emailSchema, v)).toBe(false),
  );
  it("trims and lowercases", () => expect(emailSchema.parse("  Jane@Example.COM ")).toBe("jane@example.com"));
});

describe("password rules", () => {
  it("requires length, upper, lower, number and special character", () => {
    expect(ok(newPasswordSchema, "Str0ng!pass")).toBe(true);
    expect(newPasswordSchema.safeParse("Sh0rt!").error?.issues[0].message).toMatch(/at least 8/);
    expect(newPasswordSchema.safeParse("nouppercase1!").error?.issues[0].message).toBe("Add an uppercase letter");
    expect(newPasswordSchema.safeParse("NOLOWERCASE1!").error?.issues[0].message).toBe("Add a lowercase letter");
    expect(newPasswordSchema.safeParse("NoNumbers!!").error?.issues[0].message).toBe("Add a number");
    expect(newPasswordSchema.safeParse("NoSpecial123").error?.issues[0].message).toBe("Add a special character");
    expect(newPasswordSchema.safeParse("          ").error?.issues[0].message).toBe("Password can't be only spaces");
    expect(ok(newPasswordSchema, `Aa1!${"x".repeat(61)}`)).toBe(false);
  });

  it("rates strength weak / medium / strong", () => {
    expect(passwordStrength("abc").level).toBe("weak");
    expect(passwordStrength("Str0ng!p").level).toBe("medium");
    expect(passwordStrength("Str0ng!passphrase").level).toBe("strong");
  });

  it("requires matching confirmation", () => {
    const base = { username: "jane_doe", email: "jane@example.com", password: "Str0ng!pass" };
    expect(signupSchema.safeParse({ ...base, confirmPassword: "Str0ng!pass" }).success).toBe(true);
    const mismatch = signupSchema.safeParse({ ...base, confirmPassword: "Str0ng!pasS" });
    expect(mismatch.error?.issues[0].path).toEqual(["confirmPassword"]);
  });

  it("login rejects empty or whitespace-only values", () => {
    expect(ok(loginSchema, { identifier: "  ", password: "x" })).toBe(false);
    expect(ok(loginSchema, { identifier: "jane", password: "   " })).toBe(false);
    expect(ok(loginSchema, { identifier: "jane", password: "anything" })).toBe(true);
  });
});

describe("safeNextPath", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNextPath("/docs/abc")).toBe("/docs/abc");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
  });
});

describe("password hashing", () => {
  it("never stores the plain password and verifies correctly", async () => {
    const hash = await hashPassword("Str0ng!pass");
    expect(hash).not.toContain("Str0ng!pass");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("Str0ng!pass", hash)).toBe(true);
    expect(await verifyPassword("Str0ng!pasS", hash)).toBe(false);
    expect(await hashPassword("Str0ng!pass")).not.toBe(hash); // random salt
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("rateLimit", () => {
  it("blocks after the limit within a window and resets after it", () => {
    resetRateLimits();
    expect(rateLimit("k", 2, 1000, 0).ok).toBe(true);
    expect(rateLimit("k", 2, 1000, 10).ok).toBe(true);
    expect(rateLimit("k", 2, 1000, 20)).toEqual({ ok: false, retryAfterSeconds: 1 });
    expect(rateLimit("k", 2, 1000, 1001).ok).toBe(true);
  });
});
