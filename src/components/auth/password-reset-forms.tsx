"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, apiFetch, jsonBody } from "@/lib/api-client";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/auth-validation";
import { linkClass } from "./auth-shell";
import { FormAlert, PasswordField, PasswordStrength, SubmitButton, TextField } from "./fields";
import { useForm } from "./use-form";

export function ForgotPasswordForm() {
  const form = useForm<"email">(forgotPasswordSchema, { email: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const submitting = useRef(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setFormError(null);
    if (!form.submit().success) return;
    submitting.current = true;
    setBusy(true);
    try {
      const data = await apiFetch<{ message: string }>("/api/auth/forgot-password", jsonBody("POST", form.values));
      setSent(data.message);
    } catch (err) {
      if (err instanceof ApiError && err.fields.email) form.setServerErrors(err.fields);
      else setFormError(err instanceof Error ? err.message : "Could not send the reset link");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <FormAlert tone="success">{sent}</FormAlert>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Didn&apos;t get it? Check your spam folder or{" "}
          <button type="button" className={`cursor-pointer ${linkClass}`} onClick={() => setSent(null)}>
            try again
          </button>
          .
        </p>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField
        label="Email address"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="name@example.com"
        value={form.values.email}
        onChange={(e) => form.set("email", e.target.value)}
        onBlur={() => form.touch("email")}
        error={form.error("email")}
      />
      <SubmitButton busy={busy} busyLabel="Sending…" disabled={!form.valid}>
        Send reset link
      </SubmitButton>
    </form>
  );
}

type ResetField = "token" | "password" | "confirmPassword";

export function ResetPasswordForm({ token }: { token: string }) {
  const form = useForm<ResetField>(resetPasswordSchema, { token, password: "", confirmPassword: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const submitting = useRef(false);
  const { values } = form;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setFormError(null);
    if (!form.submit().success) return;
    submitting.current = true;
    setBusy(true);
    try {
      await apiFetch("/api/auth/reset-password", jsonBody("POST", values));
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && (err.fields.password || err.fields.confirmPassword)) form.setServerErrors(err.fields);
      else setFormError(err instanceof Error ? err.message : "Could not reset the password");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <FormAlert tone="success">Your password has been changed and you&apos;ve been signed out everywhere.</FormAlert>
        <Link href="/login?reset=1" className="btn btn-primary h-10 w-full">
          Sign in with your new password
        </Link>
      </div>
    );
  }

  const mismatch = values.confirmPassword.length >= values.password.length && values.confirmPassword && values.confirmPassword !== values.password;

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {formError ? (
        <FormAlert tone="error">
          {formError}{" "}
          <Link href="/forgot-password" className={linkClass}>
            Request a new link
          </Link>
        </FormAlert>
      ) : null}
      <div>
        <PasswordField
          label="New password"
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
        label="Confirm new password"
        name="confirmPassword"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={(e) => form.set("confirmPassword", e.target.value)}
        onBlur={() => form.touch("confirmPassword")}
        error={form.error("confirmPassword") ?? (mismatch ? "Passwords don't match" : null)}
      />
      <SubmitButton busy={busy} busyLabel="Saving…" disabled={!form.valid}>
        Set new password
      </SubmitButton>
    </form>
  );
}
