import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";

/** Shared layout for login, sign-up and password pages: logo, heading, card, footer link. */
export function AuthShell({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-[#f8f3f3] dark:bg-[#0c0c0e]">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <Link href="/login" className="mx-auto flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-semibold text-white shadow-2xs dark:border dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
            A
          </span>
          <span className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">Ajaia Docs</span>
        </Link>

        <div className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs sm:p-8 dark:border-neutral-800 dark:bg-[#141417]">
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900 sm:text-2xl dark:text-neutral-100">{title}</h1>
          <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">{description}</p>
          <div className="mt-6">{children}</div>
        </div>

        {footer ? <div className="mt-6 text-center text-sm text-neutral-600 dark:text-neutral-400">{footer}</div> : null}
      </main>
    </div>
  );
}

export function AuthCardSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900" />
      ))}
    </div>
  );
}

export const linkClass =
  "font-medium text-brand-700 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-neutral-100";
