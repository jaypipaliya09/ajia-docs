import type { PageSettings } from "./page-settings";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

export type DocPatch = { title?: string; content?: string; pageSettings?: PageSettings };

type AutosaverOptions = {
  save: (patch: DocPatch) => Promise<void>;
  onStatus: (status: SaveStatus, error?: string) => void;
  delayMs?: number;
};

/**
 * Debounced, serialized saver. Edits are merged into one pending patch; at most one
 * request is in flight, and anything edited meanwhile is sent right after it lands.
 * A failed patch is kept and merged with later edits, so the next save retries it.
 */
export function createAutosaver({ save, onStatus, delayMs = 800 }: AutosaverOptions) {
  let pending: DocPatch = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | null = null;

  const hasPending = () => Object.values(pending).some((value) => value !== undefined);

  function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (inFlight) return inFlight;
    if (!hasPending()) return Promise.resolve();

    const batch = pending;
    pending = {};
    onStatus("saving");

    inFlight = save(batch).then(
      () => {
        inFlight = null;
        if (hasPending()) return flush();
        onStatus("saved");
      },
      (err: unknown) => {
        inFlight = null;
        pending = { ...batch, ...pending };
        onStatus("error", err instanceof Error ? err.message : "Could not save");
      },
    );
    return inFlight;
  }

  function schedule(patch: DocPatch) {
    pending = { ...pending, ...patch };
    onStatus("unsaved");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), delayMs);
  }

  return {
    schedule,
    flush,
    isDirty: () => hasPending() || inFlight !== null,
  };
}
