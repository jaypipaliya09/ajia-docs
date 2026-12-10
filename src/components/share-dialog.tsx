"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, jsonBody } from "@/lib/api-client";
import type { Role, ShareEntry, UserSummary } from "@/lib/types";

type Props = {
  documentId: string;
  owner: UserSummary;
  shares: ShareEntry[];
  users: UserSummary[];
  onChange: (shares: ShareEntry[]) => void;
  onClose: () => void;
};

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "EDITOR", label: "Can edit" },
  { value: "VIEWER", label: "Can view" },
];

function Avatar({ name, tone = "default" }: { name: string; tone?: "default" | "owner" }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        tone === "owner"
          ? "bg-brand-600 text-white dark:bg-neutral-100 dark:text-neutral-900"
          : "bg-brand-100 text-brand-700 dark:bg-neutral-800 dark:text-neutral-200"
      }`}
    >
      {initial}
    </span>
  );
}

export function ShareDialog({ documentId, owner, shares, users, onChange, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<Role>("EDITOR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    // No close() in cleanup: it fires onClose, which would unmount the dialog on StrictMode re-runs.
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const sharedIds = new Set(shares.map((s) => s.user.id));
  const available = users.filter((u) => !sharedIds.has(u.id));
  const base = `/api/documents/${documentId}/shares`;
  const close = () => dialogRef.current?.close();

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function addShare(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) {
      setError("Choose a person to share with");
      return;
    }
    void run(async () => {
      const { share } = await apiFetch<{ share: ShareEntry }>(base, jsonBody("POST", { userId, role }));
      onChange([...shares, share]);
      setUserId("");
    });
  }

  function changeRole(targetId: string, nextRole: Role) {
    void run(async () => {
      await apiFetch(`${base}/${targetId}`, jsonBody("PATCH", { role: nextRole }));
      onChange(shares.map((s) => (s.user.id === targetId ? { ...s, role: nextRole } : s)));
    });
  }

  function remove(targetId: string) {
    void run(async () => {
      await apiFetch(`${base}/${targetId}`, { method: "DELETE" });
      onChange(shares.filter((s) => s.user.id !== targetId));
    });
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) close();
      }}
      aria-labelledby="share-title"
      aria-describedby="share-desc"
      className="m-auto w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl shadow-black/10 backdrop:bg-neutral-950/40 backdrop:backdrop-blur-[2px] dark:border-neutral-800 dark:bg-[#141417] dark:text-neutral-100"
    >
      <header className="flex items-start justify-between gap-4 px-6 pt-5">
        <div>
          <h2 id="share-title" className="text-base font-semibold tracking-tight">
            Share document
          </h2>
          <p id="share-desc" className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
            People you add will see it under &ldquo;Shared with me&rdquo;.
          </p>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="-mr-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>

      <div className="px-6 pt-4 pb-5">
        {available.length > 0 ? (
          <form onSubmit={addShare} className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="share-user">
              Person
            </label>
            <select
              id="share-user"
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                setError(null);
              }}
              disabled={busy}
              className={`field-select w-full min-w-0 sm:w-auto sm:flex-1 ${userId ? "" : "text-neutral-500 dark:text-neutral-400"}`}
            >
              <option value="">Add a person…</option>
              {available.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {u.email}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <label className="sr-only" htmlFor="share-role">
                Permission
              </label>
              <select
                id="share-role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                disabled={busy}
                className="field-select flex-1 sm:w-32 sm:flex-none"
              >
                {ROLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={busy} className="btn btn-primary">
                {busy ? "Sharing…" : "Share"}
              </button>
            </div>
          </form>
        ) : (
          <p className="flex items-center gap-2 rounded-lg border border-brand-100 bg-brand-50 px-3 py-2.5 text-sm text-brand-700 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Everyone in this workspace already has access.
          </p>
        )}

        {error ? (
          <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        ) : null}

        <h3 className="mt-6 text-xs font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
          People with access · {shares.length + 1}
        </h3>
        <ul className="mt-2 -mx-2">
          <li className="flex items-center gap-3 rounded-lg px-2 py-2">
            <Avatar name={owner.name} tone="owner" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {owner.name} <span className="font-normal text-neutral-500 dark:text-neutral-400">(you)</span>
              </span>
              <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{owner.email}</span>
            </span>
            <span className="pr-1 text-sm text-neutral-500 dark:text-neutral-400">Owner</span>
          </li>
          {shares.map((s) => (
            <li
              key={s.user.id}
              className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-brand-50/60 dark:hover:bg-neutral-800/40"
            >
              <Avatar name={s.user.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{s.user.name}</span>
                <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{s.user.email}</span>
              </span>
              <select
                aria-label={`Permission for ${s.user.name}`}
                value={s.role}
                disabled={busy}
                onChange={(e) => changeRole(s.user.id, e.target.value as Role)}
                className="field-select h-8 w-[6.75rem] shrink-0 text-[13px] sm:w-[7.5rem]"
              >
                {ROLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => remove(s.user.id)}
                disabled={busy}
                aria-label={`Remove ${s.user.name}`}
                title="Remove access"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <footer className="flex justify-end border-t border-neutral-100 bg-neutral-50/60 px-6 py-3 dark:border-neutral-800 dark:bg-neutral-900/40">
        <button type="button" onClick={close} className="btn btn-secondary">
          Done
        </button>
      </footer>
    </dialog>
  );
}
