import { describe, expect, it } from "vitest";
import { computePageLayout, type MeasuredBlock } from "@/components/editor/pagination-layout";
import { DEFAULT_PAGE_SETTINGS, pageNumberFor, parsePageSettings, pageSettingsSchema, regionHtml } from "@/lib/page-settings";

const geometry = { contentHeight: 100, stride: 150 }; // 100px of content per page, 50px between content areas

/** Consecutive 30px blocks starting at 0. */
const blocks = (n: number, height = 30): MeasuredBlock[] =>
  Array.from({ length: n }, (_, i) => ({ pos: i * 10, top: i * height, bottom: (i + 1) * height }));

describe("computePageLayout", () => {
  it("keeps everything on one page when it fits", () => {
    expect(computePageLayout(blocks(3), geometry)).toEqual({ spacers: [], pageCount: 1 });
  });

  it("moves a block that would cross the page end to the next page", () => {
    // Block 3 spans 90–120 and overflows page 1 (0–100); it must start at 150.
    const layout = computePageLayout(blocks(5), geometry);
    expect(layout.spacers).toEqual([{ pos: 30, height: 60 }]);
    expect(layout.pageCount).toBe(2);
  });

  it("starts the block after an explicit page break on a new page", () => {
    const input: MeasuredBlock[] = [
      { pos: 0, top: 0, bottom: 20 },
      { pos: 5, top: 20, bottom: 20, pageBreak: true },
      { pos: 6, top: 20, bottom: 40 },
    ];
    const layout = computePageLayout(input, geometry);
    expect(layout.spacers).toEqual([{ pos: 6, height: 130 }]);
    expect(layout.pageCount).toBe(2);
  });

  it("adds a page for a trailing page break", () => {
    const input: MeasuredBlock[] = [
      { pos: 0, top: 0, bottom: 20 },
      { pos: 5, top: 20, bottom: 20, pageBreak: true },
    ];
    expect(computePageLayout(input, geometry).pageCount).toBe(2);
  });

  it("lets a block taller than a page overflow instead of looping", () => {
    const layout = computePageLayout([{ pos: 0, top: 0, bottom: 250 }], geometry);
    expect(layout.spacers).toEqual([]);
    expect(layout.pageCount).toBeGreaterThanOrEqual(2);
  });

  it("returns a single page for invalid geometry", () => {
    expect(computePageLayout(blocks(10), { contentHeight: 0, stride: 0 })).toEqual({ spacers: [], pageCount: 1 });
  });
});

describe("page settings", () => {
  it("fills defaults and rejects invalid values", () => {
    expect(pageSettingsSchema.parse({})).toEqual(DEFAULT_PAGE_SETTINGS);
    expect(pageSettingsSchema.safeParse({ margins: { top: 9, right: 1, bottom: 1, left: 1 } }).success).toBe(false);
    expect(pageSettingsSchema.safeParse({ pageNumbers: { position: "middle" } }).success).toBe(false);
    expect(pageSettingsSchema.safeParse({ pageColor: "red" }).success).toBe(false);
  });

  it("falls back to defaults for corrupt stored data", () => {
    expect(parsePageSettings({ orientation: 42 })).toEqual(DEFAULT_PAGE_SETTINGS);
    expect(parsePageSettings(null)).toEqual(DEFAULT_PAGE_SETTINGS);
  });

  it("computes page numbers from the page index, start number and first-page rule", () => {
    const s = pageSettingsSchema.parse({ pageNumbers: { enabled: true, startAt: 5, showOnFirstPage: false } });
    expect(pageNumberFor(s, 0)).toBeNull();
    expect(pageNumberFor(s, 1)).toBe(6);
    expect(pageNumberFor(s, 3)).toBe(8);
    expect(pageNumberFor(DEFAULT_PAGE_SETTINGS, 0)).toBeNull();
  });

  it("uses the first-page header only when 'different first page' is on", () => {
    const s = pageSettingsSchema.parse({ header: { html: "<p>All</p>", firstHtml: "<p>Cover</p>" } });
    expect(regionHtml(s, "header", 0)).toBe("<p>All</p>");
    const diff = { ...s, differentFirstPage: true };
    expect(regionHtml(diff, "header", 0)).toBe("<p>Cover</p>");
    expect(regionHtml(diff, "header", 1)).toBe("<p>All</p>");
  });
});
