"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

const ACCEPT = ".txt,.md,.markdown,.docx";
const MAX_BYTES = 2 * 1024 * 1024;

export function ImportButton() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  // Navigation to the new document runs in a transition so the button stays busy until it lands.
  const [navigating, startNavigation] = useTransition();
  const busy = uploading || navigating;
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;

    setError(null);
    // Fast client-side check; the server re-validates everything.
    if (file.size > MAX_BYTES) {
      setError("File is larger than 2 MB");
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const { document } = await apiFetch<{ document: { id: string } }>("/api/import", {
        method: "POST",
        body,
      });
      startNavigation(() => router.push(`/docs/${document.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      // Always reset: with cacheComponents the dashboard stays mounted (hidden) after
      // navigating away, so leftover state would still show "Importing…" on return.
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col items-end">
      <input ref={inputRef} type="file" accept={ACCEPT} onChange={onFile} className="hidden" aria-hidden="true" tabIndex={-1} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        title="Import .txt, .md or .docx (max 2 MB)"
        className="btn btn-secondary disabled:cursor-wait"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
        </svg>
        {busy ? "Importing…" : "Import file"}
      </button>
      {error ? (
        <p role="alert" className="mt-1.5 max-w-xs text-right text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
