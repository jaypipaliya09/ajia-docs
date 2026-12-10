"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Check, CircleAlert, Eye, EyeOff, LoaderCircle, X } from "lucide-react";
import { PASSWORD_RULES, passwordStrength } from "@/lib/auth-validation";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  /** Shown on the right of the label row (e.g. "Forgot password?"). */
  aside?: ReactNode;
  /** Status under the field when there's no error (e.g. "Username is available"). */
  status?: { tone: "ok" | "pending"; text: string } | null;
  trailing?: ReactNode;
};

export function TextField({ label, error, hint, aside, status, trailing, className, ...input }: FieldProps) {
  const id = useId();
  const describedBy = [error ? `${id}-error` : null, !error && status ? `${id}-status` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative mt-1.5">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`field-input h-10 rounded-lg ${trailing ? "pr-10" : ""}`}
          {...input}
        />
        {trailing ? <div className="absolute inset-y-0 right-0 flex items-center pr-1.5">{trailing}</div> : null}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : status ? (
        <p
          id={`${id}-status`}
          aria-live="polite"
          className={`mt-1.5 flex items-center gap-1.5 text-xs ${status.tone === "ok" ? "text-emerald-600 dark:text-emerald-400" : "text-neutral-500 dark:text-neutral-400"}`}
        >
          {status.tone === "ok" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {status.text}
        </p>
      ) : null}
      {hint ? (
        <div id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

/** Password input with a show/hide toggle. Hidden by default. */
export function PasswordField(props: Omit<FieldProps, "type" | "trailing">) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? "text" : "password"}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      }
    />
  );
}

const LEVEL = {
  weak: { label: "Weak", bar: "bg-red-500", text: "text-red-600 dark:text-red-400" },
  medium: { label: "Medium", bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" },
  strong: { label: "Strong", bar: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
} as const;

/** Live strength meter plus the checklist of password rules. */
export function PasswordStrength({ value }: { value: string }) {
  const { level, score } = passwordStrength(value);
  const style = LEVEL[level];
  return (
    <div className="mt-2.5">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${value && i <= score ? style.bar : "bg-neutral-200 dark:bg-neutral-800"}`}
            />
          ))}
        </div>
        <span className={`w-14 text-right text-xs font-medium ${value ? style.text : "text-neutral-400"}`} aria-live="polite">
          {value ? style.label : ""}
          <span className="sr-only">{value ? ` password strength` : ""}</span>
        </span>
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-x-3 gap-y-1 text-xs sm:grid-cols-2" aria-label="Password requirements">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(value);
          return (
            <li key={rule.id} className={`flex items-center gap-1.5 ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-neutral-500 dark:text-neutral-400"}`}>
              {ok ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />}
              {rule.label}
              <span className="sr-only">{ok ? " (met)" : " (not met)"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function FormAlert({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
        tone === "error"
          ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
      }`}
    >
      {tone === "error" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
      <div>{children}</div>
    </div>
  );
}

export function SubmitButton({ busy, busyLabel, children, disabled }: { busy: boolean; busyLabel: string; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="submit" disabled={busy || disabled} aria-busy={busy || undefined} className="btn btn-primary h-10 w-full">
      {busy ? (
        <>
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
