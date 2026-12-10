import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listDocumentsForUser } from "@/lib/documents";
import { ThemeToggle } from "@/components/theme-toggle";
import { ImportButton } from "@/components/import-button";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { createDocAction } from "./actions";
import { logout } from "./login/actions";

const fmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-neutral-200 bg-white/80 dark:border-neutral-800/80 dark:bg-[#111114]/80">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
          <span className="text-sm font-semibold tracking-tight">Ajaia Docs</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-6 py-8">
        <div className="h-7 w-36 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="mt-6 h-32 animate-pulse rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]" />
      </main>
    </div>
  );
}

function DocumentIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}

async function Dashboard() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { owned, shared } = await listDocumentsForUser(user.id);
  const initial = user.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/85 backdrop-blur-sm dark:border-neutral-800/80 dark:bg-[#111114]/85">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-brand-600 text-xs font-semibold text-white dark:border dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              A
            </span>
            <span>Ajaia Docs</span>
          </Link>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="hidden h-4 w-px bg-neutral-200 sm:block dark:bg-neutral-800" aria-hidden="true" />
            <div className="hidden items-center gap-2 text-sm text-neutral-600 sm:flex dark:text-neutral-400">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-xs font-medium text-brand-700 dark:bg-neutral-800 dark:text-neutral-200">
                {initial}
              </span>
              <span className="font-medium text-neutral-900 dark:text-neutral-100">{user.name}</span>
              {user.name !== user.username ? <span className="text-xs text-neutral-500 dark:text-neutral-400">@{user.username}</span> : null}
            </div>
            <form action={logout}>
              <button
                type="submit"
                className="btn btn-secondary h-7 px-2.5 text-xs"
              >
                Log out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
        <RefreshOnReturn />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Documents
            </h1>
            <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
              {owned.length} owned · {shared.length} shared with you
            </p>
            <p className="mt-0.5 text-xs text-neutral-400 dark:text-neutral-500">
              Import supports .txt, .md and .docx files up to 2 MB.
            </p>
          </div>

          <div className="flex items-start gap-2">
            <ImportButton />
            <form action={createDocAction}>
              <button
                type="submit"
                className="btn btn-primary"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                New document
              </button>
            </form>
          </div>
        </div>

        <section className="mt-8" aria-labelledby="owned-heading">
          <div className="flex items-baseline justify-between">
            <h2 id="owned-heading" className="text-xs font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              My documents
            </h2>
            <span className="text-xs tabular-nums text-neutral-400 dark:text-neutral-500">{owned.length}</span>
          </div>

          {owned.length === 0 ? (
            <div className="mt-3 rounded-lg border border-dashed border-brand-200 bg-white/70 px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900/30">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">No documents yet</p>
              <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                Create a blank document to start writing and sharing.
              </p>
              <form action={createDocAction} className="mt-4">
                <button
                  type="submit"
                  className="btn btn-secondary"
                >
                  Create your first document
                </button>
              </form>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800/80 dark:border-neutral-800 dark:bg-[#141417]">
              {owned.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/docs/${d.id}`}
                    className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-brand-50/70 focus-visible:bg-brand-50/70 focus-visible:outline-none dark:hover:bg-neutral-800/40 dark:focus-visible:bg-neutral-800/40"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <DocumentIcon />
                      <span className="truncate text-sm font-medium text-neutral-900 group-hover:text-neutral-950 dark:text-neutral-100 dark:group-hover:text-white">
                        {d.title}
                      </span>
                    </span>

                    <span className="flex shrink-0 items-center gap-2.5 text-xs">
                      {d._count.shares > 0 && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-600/15 ring-inset dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/20">
                          Shared · {d._count.shares}
                        </span>
                      )}
                      <span className="hidden rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700 ring-1 ring-brand-100 ring-inset sm:inline-block dark:bg-neutral-800 dark:text-neutral-300">
                        Owner
                      </span>
                      <time
                        dateTime={d.updatedAt.toISOString()}
                        className="hidden tabular-nums text-neutral-500 sm:inline dark:text-neutral-400"
                      >
                        {fmt.format(d.updatedAt)}
                      </time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8" aria-labelledby="shared-heading">
          <div className="flex items-baseline justify-between">
            <h2 id="shared-heading" className="text-xs font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Shared with me
            </h2>
            <span className="text-xs tabular-nums text-neutral-400 dark:text-neutral-500">{shared.length}</span>
          </div>

          {shared.length === 0 ? (
            <div className="mt-3 rounded-lg border border-neutral-200 bg-white/60 px-6 py-8 text-center dark:border-neutral-800 dark:bg-neutral-900/30">
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Nothing shared with you yet. Documents others share with you will appear here.
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800/80 dark:border-neutral-800 dark:bg-[#141417]">
              {shared.map(({ role, document: d }) => (
                <li key={d.id}>
                  <Link
                    href={`/docs/${d.id}`}
                    className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-brand-50/70 focus-visible:bg-brand-50/70 focus-visible:outline-none dark:hover:bg-neutral-800/40 dark:focus-visible:bg-neutral-800/40"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <DocumentIcon />
                      <span className="min-w-0 truncate">
                        <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          {d.title}
                        </span>
                        <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">
                          by {d.owner.name}
                        </span>
                      </span>
                    </span>

                    <span className="flex shrink-0 items-center gap-2.5 text-xs">
                      <span
                        className={
                          role === "EDITOR"
                            ? "rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-sky-600/15 ring-inset dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-500/20"
                            : "rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                        }
                      >
                        {role === "EDITOR" ? "Can edit" : "View only"}
                      </span>
                      <time
                        dateTime={d.updatedAt.toISOString()}
                        className="hidden tabular-nums text-neutral-500 sm:inline dark:text-neutral-400"
                      >
                        {fmt.format(d.updatedAt)}
                      </time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
