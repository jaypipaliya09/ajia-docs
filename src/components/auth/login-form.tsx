"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { apiFetch, jsonBody } from "@/lib/api-client";
import { loginSchema } from "@/lib/auth-validation";
import { linkClass } from "./auth-shell";
import { FormAlert, PasswordField, SubmitButton, TextField } from "./fields";
import { useForm } from "./use-form";

type Field = "identifier" | "password";

export function LoginForm({ next, notice }: { next: string; notice?: string | null }) {
  const form = useForm<Field>(loginSchema, { identifier: "", password: "" });
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const submitting = useRef(false);
  const { values } = form;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setFormError(null);
    const parsed = form.submit();
    if (!parsed.success) return;

    submitting.current = true;
    setBusy(true);
    try {
      await apiFetch("/api/auth/login", jsonBody("POST", { ...values, remember }));
      window.location.assign(next);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not sign in");
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}

      <TextField
        label="Email or username"
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="name@example.com or jane_doe"
        value={values.identifier}
        onChange={(e) => form.set("identifier", e.target.value)}
        onBlur={() => form.touch("identifier")}
        error={form.error("identifier")}
      />

      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        value={values.password}
        onChange={(e) => form.set("password", e.target.value)}
        onBlur={() => form.touch("password")}
        error={form.error("password")}
        aside={
          <Link href="/forgot-password" className={`text-xs ${linkClass}`}>
            Forgot password?
          </Link>
        }
      />

      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-brand-600" />
        Keep me signed in for 30 days
      </label>

      <SubmitButton busy={busy} busyLabel="Signing in…" disabled={!form.valid}>
        Sign in
      </SubmitButton>
    </form>
  );
}
