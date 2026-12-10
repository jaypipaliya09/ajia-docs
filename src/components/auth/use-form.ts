"use client";

import { useState } from "react";
import type { z } from "zod";
import { fieldErrors } from "@/lib/auth-validation";

/**
 * Small form-state hook (the project has no form library; zod is already used everywhere).
 * Errors appear after a field is blurred or the form is submitted, update as the user types
 * from then on, and server errors for a field clear as soon as it is edited.
 */
export function useForm<F extends string>(schema: z.ZodType, initial: Record<F, string>) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<F, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<F, string>>>({});

  const parsed = schema.safeParse(values);
  const clientErrors = (parsed.success ? {} : fieldErrors(parsed.error)) as Partial<Record<F, string>>;

  return {
    values,
    valid: parsed.success,
    clientErrors,
    touched,
    error(name: F): string | null {
      if (serverErrors[name]) return serverErrors[name]!;
      return submitted || touched[name] ? (clientErrors[name] ?? null) : null;
    },
    set(name: F, value: string) {
      setValues((v) => ({ ...v, [name]: value }));
      if (serverErrors[name]) setServerErrors((e) => ({ ...e, [name]: undefined }));
    },
    touch(name: F) {
      setTouched((t) => (t[name] ? t : { ...t, [name]: true }));
    },
    submit() {
      setSubmitted(true);
      return parsed;
    },
    setServerErrors(errors: Record<string, string>) {
      setServerErrors(errors as Partial<Record<F, string>>);
    },
  };
}
