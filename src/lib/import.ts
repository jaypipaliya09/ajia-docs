import { Marked } from "marked";
import { TITLE_STYLE_MAP, applyColorMarkers, applyTitleClasses, prepareDocxColors } from "./docx-colors";
import { HttpError } from "./http";
import { MAX_TITLE } from "./validation";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const SUPPORTED_EXTENSIONS = [".txt", ".md", ".markdown", ".docx"] as const;
export const SUPPORTED_LABEL = ".txt, .md, .docx (max 2 MB)";

type ImportKind = "text" | "markdown" | "docx";

const KIND_BY_EXT: Record<(typeof SUPPORTED_EXTENSIONS)[number], ImportKind> = {
  ".txt": "text",
  ".md": "markdown",
  ".markdown": "markdown",
  ".docx": "docx",
};

function extensionOf(filename: string) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot).toLowerCase();
}

/** Validates name and size before reading the file. Throws HttpError with a user-facing message. */
export function validateImportFile(filename: string, size: number): ImportKind {
  const ext = extensionOf(filename);
  const kind = KIND_BY_EXT[ext as keyof typeof KIND_BY_EXT];
  if (!kind) {
    throw new HttpError(415, `Unsupported file type${ext ? ` "${ext}"` : ""}. Supported: ${SUPPORTED_LABEL}.`);
  }
  if (size === 0) throw new HttpError(400, "The file is empty");
  if (size > MAX_IMPORT_BYTES) throw new HttpError(413, "File is larger than 2 MB");
  return kind;
}

/** "Q3 plan.final.md" -> "Q3 plan.final" */
export function titleFromFilename(filename: string) {
  const base = filename.replace(/^.*[\\/]/, "");
  const ext = extensionOf(base);
  const stem = (ext ? base.slice(0, -ext.length) : base).trim();
  return (stem || "Imported document").slice(0, MAX_TITLE);
}

export function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Plain text -> paragraphs; blank lines split paragraphs, single newlines become <br>. */
export function textToHtml(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// Raw HTML inside Markdown is escaped, so an imported file cannot inject markup.
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
  },
});

export function markdownToHtml(md: string) {
  return markdown.parse(md, { async: false });
}

async function docxToHtml(original: Buffer) {
  const mammoth = await import("mammoth");
  // Keep text colour and highlight, which mammoth drops on its own (see docx-colors.ts).
  const { buffer, table } = await prepareDocxColors(original);
  const { value } = await mammoth.convertToHtml({ buffer }, { styleMap: TITLE_STYLE_MAP });
  return applyTitleClasses(applyColorMarkers(value, table));
}

/** Converts an uploaded file into editor HTML. */
export async function convertFileToHtml(kind: ImportKind, bytes: ArrayBuffer): Promise<string> {
  const html =
    kind === "docx"
      ? await docxToHtml(Buffer.from(bytes))
      : kind === "markdown"
        ? markdownToHtml(decodeUtf8(bytes))
        : textToHtml(decodeUtf8(bytes));

  if (!html.replace(/<[^>]*>/g, "").trim()) {
    throw new HttpError(400, "The file has no readable text");
  }
  return html;
}

function decodeUtf8(bytes: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    throw new HttpError(400, "The file is not valid UTF-8 text");
  }
}
