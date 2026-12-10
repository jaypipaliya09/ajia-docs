import { z } from "zod";

/**
 * Page-related settings stored with each document (Document.pageSettings, JSON).
 * Shared by the API (validation), the editor (layout, headers/footers) and every exporter.
 * Lengths are in inches; header/footer content is HTML produced by the same TipTap schema
 * as the body and is only ever rendered after being re-parsed through that schema.
 */

export const MAX_HEADER_HTML = 50_000;

export const PAGE_NUMBER_POSITIONS = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;
export type PageNumberPosition = (typeof PAGE_NUMBER_POSITIONS)[number];

const inches = (max: number) => z.number().finite().min(0).max(max);
const html = z.string().max(MAX_HEADER_HTML, "Header or footer is too large");

const regionSchema = z.object({
  /** Content on every page (or every page after the first when differentFirstPage). */
  html: html.default(""),
  /** Content on the first page when differentFirstPage is on. */
  firstHtml: html.default(""),
  /** Distance from the page edge to the header/footer, in inches. */
  distance: inches(2).default(0.5),
});

export const pageSettingsSchema = z.object({
  orientation: z.enum(["portrait", "landscape"]).default("portrait"),
  margins: z
    .object({ top: inches(3), right: inches(3), bottom: inches(3), left: inches(3) })
    .default({ top: 1, right: 1, bottom: 1, left: 1 }),
  pageColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Page color must be a hex color")
    .default("#ffffff"),
  header: regionSchema.default({ html: "", firstHtml: "", distance: 0.5 }),
  footer: regionSchema.default({ html: "", firstHtml: "", distance: 0.5 }),
  differentFirstPage: z.boolean().default(false),
  pageNumbers: z
    .object({
      enabled: z.boolean().default(false),
      position: z.enum(PAGE_NUMBER_POSITIONS).default("bottom-right"),
      startAt: z.number().int().min(0).max(9999).default(1),
      showOnFirstPage: z.boolean().default(true),
    })
    .default({ enabled: false, position: "bottom-right", startAt: 1, showOnFirstPage: true }),
});

export type PageSettings = z.infer<typeof pageSettingsSchema>;

export const DEFAULT_PAGE_SETTINGS: PageSettings = pageSettingsSchema.parse({});

/** Reads stored settings leniently: anything invalid or missing falls back to defaults. */
export function parsePageSettings(value: unknown): PageSettings {
  const parsed = pageSettingsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : DEFAULT_PAGE_SETTINGS;
}

/** US Letter in inches, honouring orientation. */
export function paperSize(settings: Pick<PageSettings, "orientation">) {
  return settings.orientation === "landscape" ? { width: 11, height: 8.5 } : { width: 8.5, height: 11 };
}

/** Header/footer HTML for a page (0-based index). */
export function regionHtml(settings: PageSettings, region: "header" | "footer", pageIndex: number) {
  const r = settings[region];
  return settings.differentFirstPage && pageIndex === 0 ? r.firstHtml : r.html;
}

/** The page number to show on a page (0-based index), or null when hidden. */
export function pageNumberFor(settings: PageSettings, pageIndex: number) {
  const { enabled, startAt, showOnFirstPage } = settings.pageNumbers;
  if (!enabled) return null;
  if (pageIndex === 0 && !showOnFirstPage) return null;
  return startAt + pageIndex;
}

/** True when an HTML string has visible content (text or an image). */
export function hasContent(htmlString: string) {
  return /<img\b/i.test(htmlString) || htmlString.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;
}
