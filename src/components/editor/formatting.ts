import type { Editor } from "@tiptap/react";
import { DEFAULT_FONT_SIZE, getBlockStyle } from "./extensions/block-format";

export const FONTS: { label: string; value: string }[] = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Calibri", value: "Calibri, Carlito, sans-serif" },
  { label: "Courier New", value: "\"Courier New\", Courier, monospace" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Roboto", value: "Roboto, var(--font-roboto), sans-serif" },
  { label: "Times New Roman", value: "\"Times New Roman\", Times, serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
];
export const DEFAULT_FONT = "Arial";

export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96];
export const MIN_FONT_SIZE = 1;
export const MAX_FONT_SIZE = 400;

export const ZOOM_LEVELS = [50, 75, 90, 100, 125, 150, 200];

export const LINE_SPACINGS: { label: string; value: string | null }[] = [
  { label: "Single", value: "1" },
  { label: "1.15", value: null }, // document default
  { label: "1.5", value: "1.5" },
  { label: "Double", value: "2" },
];

/** Google Docs-like palette: a grey ramp, vivid hues, then light-to-dark tints. */
export const COLOR_PALETTE: string[][] = [
  ["#000000", "#434343", "#666666", "#999999", "#b7b7b7", "#cccccc", "#d9d9d9", "#efefef", "#f3f3f3", "#ffffff"],
  ["#980000", "#ff0000", "#ff9900", "#ffff00", "#00ff00", "#00ffff", "#4a86e8", "#0000ff", "#9900ff", "#ff00ff"],
  ["#e6b8af", "#f4cccc", "#fce5cd", "#fff2cc", "#d9ead3", "#d0e0e3", "#c9daf8", "#cfe2f3", "#d9d2e9", "#ead1dc"],
  ["#dd7e6b", "#ea9999", "#f9cb9c", "#ffe599", "#b6d7a8", "#a2c4c9", "#a4c2f4", "#9fc5e8", "#b4a7d6", "#d5a6bd"],
  ["#cc4125", "#e06666", "#f6b26b", "#ffd966", "#93c47d", "#76a5af", "#6d9eeb", "#6fa8dc", "#8e7cc3", "#c27ba0"],
  ["#a61c00", "#cc0000", "#e69138", "#f1c232", "#6aa84f", "#45818e", "#3c78d8", "#3d85c6", "#674ea7", "#a64d79"],
  ["#5b0f00", "#660000", "#783f04", "#7f6000", "#274e13", "#0c343d", "#1c4587", "#073763", "#20124d", "#4c1130"],
];

/** "14pt" -> 14, "16px" -> 12, otherwise null. */
export function parseFontSize(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^([\d.]+)(pt|px)?$/.exec(value.trim());
  if (!match) return null;
  const n = Number(match[1]);
  return match[2] === "px" ? Math.round(n * 0.75 * 10) / 10 : n;
}

/** Font size at the cursor: explicit text style, else the block style's default. */
export function currentFontSize(editor: Editor): number {
  const explicit = parseFontSize(editor.getAttributes("textStyle").fontSize);
  if (explicit) return explicit;
  return DEFAULT_FONT_SIZE[getBlockStyle(editor.state.selection.$from.parent)];
}

/** Next size in the preset list (Google Docs behaviour for the +/- buttons). */
export function stepFontSize(current: number, direction: 1 | -1): number {
  if (direction === 1) return FONT_SIZES.find((s) => s > current) ?? Math.min(current + 12, MAX_FONT_SIZE);
  const smaller = [...FONT_SIZES].reverse().find((s) => s < current);
  return smaller ?? Math.max(current - 1, MIN_FONT_SIZE);
}

export function clampFontSize(n: number) {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(n * 2) / 2));
}

/** Label of the font family at the cursor, matched against the font list. */
export function currentFontLabel(editor: Editor): string {
  const family = editor.getAttributes("textStyle").fontFamily as string | undefined;
  if (!family) return DEFAULT_FONT;
  const first = family.split(",")[0].replace(/["']/g, "").trim();
  return FONTS.find((f) => f.label.toLowerCase() === first.toLowerCase())?.label ?? first;
}

/** Accepts http(s)/mailto links; adds https:// to bare domains. Returns null if unsafe. */
export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^mailto:/i.test(value)) return value;
  const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withProtocol);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function wordCount(text: string) {
  const words = text.trim().match(/\S+/g)?.length ?? 0;
  return { words, characters: text.length, charactersNoSpaces: text.replace(/\s/g, "").length };
}
