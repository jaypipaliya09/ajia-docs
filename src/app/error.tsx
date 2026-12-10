"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
        We couldn&apos;t load this page. Check that the database is reachable, then try again.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="btn btn-primary mt-6"
      >
        Try again
      </button>
    </main>
  );
}
