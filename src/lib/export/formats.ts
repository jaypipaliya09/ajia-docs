import type { ExportInput, ExportOutput } from "./model";

/**
 * Export formats offered under File → Download. Only formats with a working converter are
 * listed. Each converter lives in its own module and is loaded on demand, so the libraries
 * (docx, pdfmake, …) are only downloaded when the user actually exports.
 */
export const EXPORT_FORMATS = [
  {
    id: "docx",
    label: "Microsoft Word",
    extension: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  { id: "odt", label: "OpenDocument Text", extension: "odt", mime: "application/vnd.oasis.opendocument.text" },
  { id: "pdf", label: "PDF document", extension: "pdf", mime: "application/pdf" },
  { id: "rtf", label: "Rich Text Format", extension: "rtf", mime: "application/rtf" },
  { id: "txt", label: "Plain text", extension: "txt", mime: "text/plain;charset=utf-8" },
  { id: "html", label: "Web page", extension: "html", mime: "text/html;charset=utf-8" },
  { id: "md", label: "Markdown", extension: "md", mime: "text/markdown;charset=utf-8" },
  { id: "epub", label: "EPUB publication", extension: "epub", mime: "application/epub+zip" },
] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportFormatId = ExportFormat["id"];

export type Converter = (input: ExportInput) => Promise<ExportOutput>;

export async function loadConverter(id: ExportFormatId): Promise<Converter> {
  switch (id) {
    case "docx":
      return (await import("./docx")).toDocx;
    case "odt":
      return (await import("./odt")).toOdt;
    case "pdf":
      return (await import("./pdf")).toPdf;
    case "rtf":
      return (await import("./rtf")).toRtf;
    case "txt":
      return (await import("./text")).toText;
    case "html":
      return (await import("./html")).toHtml;
    case "md":
      return (await import("./markdown")).toMarkdown;
    case "epub":
      return (await import("./epub")).toEpub;
  }
}

export function formatById(id: ExportFormatId): ExportFormat {
  return EXPORT_FORMATS.find((f) => f.id === id)!;
}

/**
 * Refuses to hand the user an empty or obviously broken file.
 * Checks the signature each format must start with.
 */
export function assertValidOutput(id: ExportFormatId, output: ExportOutput) {
  const bytes = typeof output === "string" ? new TextEncoder().encode(output) : output;
  if (bytes.length === 0) throw new Error("The export produced an empty file");
  const head = new TextDecoder().decode(bytes.subarray(0, 8));
  const ok =
    id === "docx" || id === "odt" || id === "epub"
      ? bytes[0] === 0x50 && bytes[1] === 0x4b // "PK" zip
      : id === "pdf"
        ? head.startsWith("%PDF-")
        : id === "rtf"
          ? head.startsWith("{\\rtf1") && balancedBraces(typeof output === "string" ? output : new TextDecoder().decode(bytes))
          : true;
  if (!ok) throw new Error(`The ${formatById(id).label} file could not be generated correctly`);
}

function balancedBraces(rtf: string) {
  let depth = 0;
  for (let i = 0; i < rtf.length; i++) {
    const ch = rtf[i];
    if (ch === "\\") {
      i++; // skip escaped character
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) return false;
  }
  return depth === 0;
}
