"use client";

import { useRef, useState, type FormEvent } from "react";
import { ApiError, apiFetch, jsonBody } from "@/lib/api-client";
import { emailSchema, signupSchema, usernameSchema, USERNAME_MAX } from "@/lib/auth-validation";
import { FormAlert, PasswordField, PasswordStrength, SubmitButton, TextField } from "./fields";
import { useForm } from "./use-form";

type Field = "username" | "email" | "password" | "confirmPassword";
type Availability = { value: string; state: "checking" | "available" | "taken" | "error"; message?: string };

/** Debounced "is this username/email free?" check against /api/auth/availability. */
function useAvailability(kind: "username" | "email") {
  const [result, setResult] = useState<Availability | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef("");
  const schema = kind === "username" ? usernameSchema : emailSchema;

  async function run(raw: string) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return;
    const value = parsed.data;
    latest.current = value;
    setResult({ value, state: "checking" });
    try {
      const data = await apiFetch<{ available: boolean; error?: string }>(`/api/auth/availability?${kind}=${encodeURIComponent(value)}`);
      if (latest.current !== value) return; // a newer check started
      setResult({ value, state: data.available ? "available" : "taken", message: data.error });
    } catch {
      if (latest.current === value) setResult({ value, state: "error" });
    }
  }

  return {
    /** Current result for this exact value (normalised), if any. */
    forValue(raw: string) {
      const parsed = schema.safeParse(raw);
      return parsed.success && result?.value === parsed.data ? result : null;
    },
    schedule(raw: string, delay = 450) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(raw), delay);
    },
    now(raw: string) {
      clearTimeout(timer.current);
      const parsed = schema.safeParse(raw);
      if (parsed.success && result?.value === parsed.data && result.state !== "error") return;
      void run(raw);
    },
  };
}

export function SignupForm({ next }: { next: string }) {
  const form = useForm<Field>(signupSchema, { username: "", email: "", password: "", confirmPassword: "" });
  const username = useAvailability("username");
  const email = useAvailability("email");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const submitting = useRef(false);

  const { values } = form;
  const usernameCheck = username.forValue(values.username);
  const emailCheck = email.forValue(values.email);
  const taken = usernameCheck?.state === "taken" || emailCheck?.state === "taken";
  const checking = usernameCheck?.state === "checking" || emailCheck?.state === "checking";

  // Confirm password: show a mismatch as soon as it's clearly wrong, not after the first key.
  const confirmDiverged =
    values.confirmPassword.length > 0 &&
    (values.confirmPassword.length >= values.password.length || !values.password.startsWith(values.confirmPassword));
  const confirmError =
    form.error("confirmPassword") ?? (confirmDiverged && values.confirmPassword !== values.password ? "Passwords don't match" : null);

  const availabilityError = (check: Availability | null) => (check?.state === "taken" ? (check.message ?? "Not available") : null);
  const availabilityStatus = (check: Availability | null, label: string) =>
    check?.state === "checking"
      ? ({ tone: "pending", text: "Checking availability…" } as const)
      : check?.state === "available"
        ? ({ tone: "ok", text: `${label} is available` } as const)
        : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return; // no double submits
    setFormError(null);
    const parsed = form.submit();
    if (!parsed.success || taken) return;

    submitting.current = true;
    setBusy(true);
    try {
      await apiFetch("/api/auth/signup", jsonBody("POST", values));
      setSuccess(true);
      // Full navigation so every server component re-renders with the new session.
      window.location.assign(next);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) form.setServerErrors(err.fields);
      else setFormError(err instanceof Error ? err.message : "Could not create your account");
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {success ? <FormAlert tone="success">Account created. Taking you to your documents…</FormAlert> : null}

      <TextField
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={USERNAME_MAX + 10}
        placeholder="e.g. jane_doe"
        value={values.username}
        onChange={(e) => {
          form.set("username", e.target.value);
          username.schedule(e.target.value);
        }}
        onBlur={() => {
          form.touch("username");
          username.now(values.username);
        }}
        error={form.error("username") ?? availabilityError(usernameCheck)}
        status={availabilityStatus(usernameCheck, "Username")}
        hint={!form.error("username") && !usernameCheck ? "3–20 characters: letters, numbers and underscores." : undefined}
      />

      <TextField
        label="Email address"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="name@example.com"
        value={values.email}
        onChange={(e) => {
          form.set("email", e.target.value);
          email.schedule(e.target.value, 700);
        }}
        onBlur={() => {
          form.touch("email");
          email.now(values.email);
        }}
        error={form.error("email") ?? availabilityError(emailCheck)}
        status={availabilityStatus(emailCheck, "Email")}
      />

      <div>
        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={(e) => form.set("password", e.target.value)}
          onBlur={() => form.touch("password")}
          error={form.error("password")}
        />
        <PasswordStrength value={values.password} />
      </div>

      <PasswordField
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={(e) => form.set("confirmPassword", e.target.value)}
        onBlur={() => form.touch("confirmPassword")}
        error={confirmError}
        status={values.confirmPassword && values.confirmPassword === values.password ? { tone: "ok", text: "Passwords match" } : null}
      />

      <SubmitButton busy={busy || success} busyLabel="Creating account…" disabled={!form.valid || taken || checking}>
        Create account
      </SubmitButton>
    </form>
  );
}
