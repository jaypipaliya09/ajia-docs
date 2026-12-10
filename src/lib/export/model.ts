import type { JSONContent } from "@tiptap/core";
import type { PageSettings } from "../page-settings";

/**
 * Shared document model for exporters. Every format walks the same ProseMirror JSON
 * (editor.getJSON()) and uses these helpers, so formatting is interpreted consistently.
 */

export type Node = JSONContent;

export type ImageData = {
  data: Uint8Array;
  mime: "image/png" | "image/jpeg";
  /** Natural size in px. */
  width: number;
  height: number;
};

export type RegionJson = { default: Node | null; first: Node | null };

export type ExportInput = {
  title: string;
  /** Body as ProseMirror JSON. */
  doc: Node;
  header: RegionJson;
  footer: RegionJson;
  /** Body / header / footer HTML (schema-serialised) for HTML-based formats. */
  html: { body: string; header: string; headerFirst: string; footer: string; footerFirst: string };
  settings: PageSettings;
  /** Loaded images by src; a missing entry means the image couldn't be loaded. */
  images: Map<string, ImageData>;
  /** ISO date used in metadata. */
  date: string;
};

export type ExportOutput = Uint8Array | string;

/* ------------------------------------------------------------------ text styles */

export type TextStyle = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  superscript: boolean;
  subscript: boolean;
  /** 6-digit lowercase hex without '#', or null. */
  color: string | null;
  highlight: string | null;
  fontFamily: string | null;
  /** Font size in points, or null for the block default. */
  fontSize: number | null;
  href: string | null;
};

export function textStyle(node: Node): TextStyle {
  const style: TextStyle = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
    superscript: false,
    subscript: false,
    color: null,
    highlight: null,
    fontFamily: null,
    fontSize: null,
    href: null,
  };
  for (const mark of node.marks ?? []) {
    const attrs = mark.attrs ?? {};
    switch (mark.type) {
      case "bold":
        style.bold = true;
        break;
      case "italic":
        style.italic = true;
        break;
      case "underline":
        style.underline = true;
        break;
      case "strike":
        style.strike = true;
        break;
      case "code":
        style.code = true;
        break;
      case "superscript":
        style.superscript = true;
        break;
      case "subscript":
        style.subscript = true;
        break;
      case "highlight":
        style.highlight = hexColor(attrs.color) ?? "ffff00";
        break;
      case "link":
        style.href = safeHref(attrs.href);
        break;
      case "textStyle":
        style.color = hexColor(attrs.color) ?? style.color;
        style.fontFamily = firstFontFamily(attrs.fontFamily) ?? style.fontFamily;
        style.fontSize = parseFontSize(attrs.fontSize) ?? style.fontSize;
        break;
    }
  }
  return style;
}

/** "#ff0000", "#f00", "rgb(255, 0, 0)" -> "ff0000". */
export function hexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{6})$/);
  if (m) return m[1];
  m = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (m) return m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
  m = v.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (m) return [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("");
  return null;
}

/** "12pt" -> 12, "16px" -> 12. */
export function parseFontSize(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^(\d+(?:\.\d+)?)(pt|px)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "px" ? n * 0.75 : n;
}

/** First family name without quotes, e.g. "'Times New Roman', serif" -> "Times New Roman". */
export function firstFontFamily(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const first = value.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return first || null;
}

export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^(https?:|mailto:)/i.test(value.trim()) ? value.trim() : null;
}

/* ------------------------------------------------------------------ blocks */

export type BlockKind = "normal" | "title" | "subtitle" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

/** Default sizes in pt; mirror the editor's CSS (DEFAULT_FONT_SIZE in block-format.ts). */
export const BLOCK_FONT_SIZE: Record<BlockKind, number> = {
  normal: 11,
  title: 26,
  subtitle: 15,
  h1: 20,
  h2: 16,
  h3: 14,
  h4: 12,
  h5: 11,
  h6: 11,
};

export const BLOCK_COLOR: Partial<Record<BlockKind, string>> = { subtitle: "666666", h3: "434343", h4: "666666", h5: "666666", h6: "666666" };

export function blockKind(node: Node): BlockKind {
  if (node.type === "heading") {
    const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1));
    return `h${level}` as BlockKind;
  }
  const style = node.attrs?.docStyle;
  return style === "title" || style === "subtitle" ? style : "normal";
}

export type Align = "left" | "center" | "right" | "justify";

export function blockAlign(node: Node): Align {
  const a = node.attrs?.textAlign;
  return a === "center" || a === "right" || a === "justify" ? a : "left";
}

/** Line height multiple (1.15 = editor default). */
export function blockLineHeight(node: Node): number {
  const v = Number.parseFloat(String(node.attrs?.lineHeight ?? ""));
  return Number.isFinite(v) && v > 0 && v < 10 ? v : 1.15;
}

/** Indent level (0.5 inch each). */
export function blockIndent(node: Node): number {
  const v = Number(node.attrs?.indent);
  return Number.isFinite(v) ? Math.max(0, Math.min(8, Math.round(v))) : 0;
}

export const INDENT_IN = 0.5;

export function plainText(node: Node): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(plainText).join("");
}

/** All image srcs in the given trees (for preloading). */
export function collectImageSources(...trees: (Node | null | undefined)[]): string[] {
  const out = new Set<string>();
  const visit = (n: Node) => {
    if (n.type === "image" && typeof n.attrs?.src === "string") out.add(n.attrs.src);
    n.content?.forEach(visit);
  };
  trees.forEach((t) => t && visit(t));
  return [...out];
}

/** Display size of an image in px, honouring a resized width and the available width. */
export function imageDisplaySize(node: Node, image: ImageData, maxWidthPx: number) {
  const ratio = image.height / image.width || 1;
  const requested = Number(node.attrs?.width);
  let width = Number.isFinite(requested) && requested > 0 ? requested : image.width;
  width = Math.min(width, maxWidthPx);
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(width * ratio)) };
}

/** Content width in px (96 dpi) between the page margins. */
export function contentWidthPx(settings: PageSettings) {
  const paperWidth = settings.orientation === "landscape" ? 11 : 8.5;
  return Math.max(96, (paperWidth - settings.margins.left - settings.margins.right) * 96);
}

export function isEmptyRegion(node: Node | null): boolean {
  if (!node) return true;
  const hasImage = collectImageSources(node).length > 0;
  return !hasImage && plainText(node).trim() === "";
}

/** Splits the title into a file name. */
export function safeFilename(title: string) {
  return title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").trim().slice(0, 100) || "document";
}

export function escapeXml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Characters not allowed in XML 1.0.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "");
}

export function base64(bytes: Uint8Array) {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
