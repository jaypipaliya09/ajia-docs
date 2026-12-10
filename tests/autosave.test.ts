import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver, type DocPatch, type SaveStatus } from "@/lib/autosave";
import { DEFAULT_PAGE_SETTINGS } from "@/lib/page-settings";

describe("createAutosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(save: (p: DocPatch) => Promise<void>) {
    const statuses: SaveStatus[] = [];
    const saver = createAutosaver({ save, onStatus: (s) => statuses.push(s), delayMs: 800 });
    return { saver, statuses };
  }

  it("debounces edits into one save with the latest content", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { saver, statuses } = setup(save);

    saver.schedule({ content: "<p>a</p>" });
    saver.schedule({ content: "<p>ab</p>" });
    saver.schedule({ title: "New title" });
    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ content: "<p>ab</p>", title: "New title" });
    expect(statuses.at(-1)).toBe("saved");
    expect(saver.isDirty()).toBe(false);
  });

  it("saves a change that only touches page settings", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { saver, statuses } = setup(save);
    const pageSettings = { ...DEFAULT_PAGE_SETTINGS, orientation: "landscape" as const };

    saver.schedule({ pageSettings });
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledWith({ pageSettings });
    expect(statuses.at(-1)).toBe("saved");
  });

  it("keeps a failed patch and retries it with later edits", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const { saver, statuses } = setup(save);

    saver.schedule({ title: "T1" });
    await vi.advanceTimersByTimeAsync(800);
    expect(statuses.at(-1)).toBe("error");
    expect(saver.isDirty()).toBe(true);

    saver.schedule({ content: "<p>x</p>" });
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenLastCalledWith({ title: "T1", content: "<p>x</p>" });
    expect(statuses.at(-1)).toBe("saved");
  });

  it("never runs two saves at once; edits during a save are sent after it", async () => {
    let release!: () => void;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
      .mockResolvedValue(undefined);
    const { saver } = setup(save);

    saver.schedule({ content: "1" });
    await vi.advanceTimersByTimeAsync(800);
    saver.schedule({ content: "2" });
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);

    release();
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ content: "2" });
  });
});
