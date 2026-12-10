import { z } from "zod";

/**
 * Validation rules for sign-up, login and password reset.
 * Shared by the forms (instant feedback) and the API routes (the source of truth).
 * Client-safe: no server imports.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;
export const EMAIL_MAX = 254;

/** Usernames are case-insensitive and stored lowercase. */
export const normalizeUsername = (value: string) => value.trim().toLowerCase();
/** Emails are trimmed and lowercased everywhere (sign-up, login, reset). */
export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const usernameSchema = z
  .string({ error: "Username is required" })
  .trim()
  .min(1, "Username is required")
  .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters`)
  .max(USERNAME_MAX, `Username must be at most ${USERNAME_MAX} characters`)
  .refine((v) => !/\s/.test(v), "Username can't contain spaces")
  .refine((v) => /^[A-Za-z0-9_]+$/.test(v), "Use only letters, numbers and underscores")
  .transform(normalizeUsername);

// Practical email check: something@domain.tld, no spaces, TLD of 2+ letters.
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

export const emailSchema = z
  .string({ error: "Email is required" })
  .trim()
  .min(1, "Email is required")
  .max(EMAIL_MAX, "Email is too long")
  .refine((v) => EMAIL_RE.test(v), "Enter a valid email address, like name@example.com")
  .transform(normalizeEmail);

export const PASSWORD_RULES = [
  { id: "length", label: `${PASSWORD_MIN}–${PASSWORD_MAX} characters`, test: (v: string) => v.length >= PASSWORD_MIN && v.length <= PASSWORD_MAX },
  { id: "upper", label: "An uppercase letter", test: (v: string) => /[A-Z]/.test(v) },
  { id: "lower", label: "A lowercase letter", test: (v: string) => /[a-z]/.test(v) },
  { id: "number", label: "A number", test: (v: string) => /[0-9]/.test(v) },
  { id: "special", label: "A special character (e.g. ! @ # $)", test: (v: string) => /[^A-Za-z0-9\s]/.test(v) },
] as const;

/** New passwords (sign-up and reset). Not trimmed: spaces are allowed inside, but not only spaces. */
export const newPasswordSchema = z
  .string({ error: "Password is required" })
  .min(1, "Password is required")
  .refine((v) => v.trim().length > 0, "Password can't be only spaces")
  .refine((v) => v.length >= PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
  .refine((v) => v.length <= PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters`)
  .refine((v) => /[A-Z]/.test(v), "Add an uppercase letter")
  .refine((v) => /[a-z]/.test(v), "Add a lowercase letter")
  .refine((v) => /[0-9]/.test(v), "Add a number")
  .refine((v) => /[^A-Za-z0-9\s]/.test(v), "Add a special character");

export const signupSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string({ error: "Confirm your password" }).min(1, "Confirm your password"),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });

export const loginSchema = z.object({
  identifier: z
    .string({ error: "Enter your username or email" })
    .trim()
    .min(1, "Enter your username or email")
    .max(EMAIL_MAX, "That's too long")
    .refine((v) => !/\s/.test(v), "Usernames and emails can't contain spaces"),
  // Existing passwords are checked as typed; only emptiness is validated here.
  password: z
    .string({ error: "Enter your password" })
    .min(1, "Enter your password")
    .max(PASSWORD_MAX, "Incorrect username/email or password")
    .refine((v) => v.trim().length > 0, "Enter your password"),
  remember: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20, "This reset link is invalid").max(200, "This reset link is invalid"),
    password: newPasswordSchema,
    confirmPassword: z.string({ error: "Confirm your password" }).min(1, "Confirm your password"),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });

export type PasswordStrength = "weak" | "medium" | "strong";

/**
 * Strength for the meter: meets all rules + length decide the level.
 * Weak: fails required rules. Medium: meets all rules. Strong: meets all and is 12+ chars or very varied.
 */
export function passwordStrength(value: string): { level: PasswordStrength; score: number } {
  if (!value) return { level: "weak", score: 0 };
  const passed = PASSWORD_RULES.filter((r) => r.test(value)).length;
  const allPassed = passed === PASSWORD_RULES.length && value.trim().length > 0;
  if (!allPassed) return { level: "weak", score: Math.max(1, Math.min(2, passed - 2)) };
  const specials = (value.match(/[^A-Za-z0-9\s]/g) ?? []).length;
  const digits = (value.match(/[0-9]/g) ?? []).length;
  const strong = value.length >= 12 || (value.length >= 10 && specials >= 2 && digits >= 2);
  return strong ? { level: "strong", score: 4 } : { level: "medium", score: 3 };
}

/** First error message per field, for forms and API responses. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Only same-site relative paths are allowed as post-login redirects. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/^\/(login|signup|forgot-password|reset-password)(\/|\?|$)/.test(value)) return "/";
  return value;
}
