import type { Editor } from "@tiptap/react";
import { hasContent, type PageSettings } from "@/lib/page-settings";
import { assertValidOutput, formatById, loadConverter, type ExportFormatId } from "@/lib/export/formats";
import { collectImageSources, safeFilename, type ExportInput, type ImageData } from "@/lib/export/model";
import { htmlToJson, sanitizeHtml } from "./safe-html";

/** Builds the exporter input from the live editor and the saved page settings. */
async function buildInput(editor: Editor, title: string, settings: PageSettings): Promise<ExportInput> {
  const region = (html: string) => (hasContent(html) ? htmlToJson(sanitizeHtml(html)) : null);
  const header = { default: region(settings.header.html), first: region(settings.header.firstHtml) };
  const footer = { default: region(settings.footer.html), first: region(settings.footer.firstHtml) };
  const doc = editor.getJSON();

  const sources = collectImageSources(doc, header.default, header.first, footer.default, footer.first);
  const images = new Map<string, ImageData>();
  await Promise.all(
    sources.map(async (src) => {
      const image = await loadImage(src);
      if (image) images.set(src, image);
    }),
  );

  return {
    title: title.trim() || "Untitled document",
    doc,
    header,
    footer,
    html: {
      body: editor.getHTML(),
      header: sanitizeHtml(settings.header.html),
      headerFirst: sanitizeHtml(settings.header.firstHtml),
      footer: sanitizeHtml(settings.footer.html),
      footerFirst: sanitizeHtml(settings.footer.firstHtml),
    },
    settings,
    images,
    date: new Date().toISOString(),
  };
}

/**
 * Loads an image and re-encodes it as PNG (or keeps JPEG) through a canvas, so every format gets
 * bytes it can embed. Images that can't be read (cross-origin without CORS) are skipped.
 */
async function loadImage(src: string): Promise<ImageData | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) return null;
    const jpeg = /^data:image\/jpe?g|\.jpe?g(\?|$)/i.test(src);
    if (jpeg) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(img, 0, 0);
    const mime = jpeg ? "image/jpeg" : "image/png";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
    if (!blob) return null;
    return { data: new Uint8Array(await blob.arrayBuffer()), mime, width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

async function render(format: ExportFormatId, editor: Editor, title: string, settings: PageSettings) {
  const [input, convert] = await Promise.all([buildInput(editor, title, settings), loadConverter(format)]);
  const output = await convert(input);
  assertValidOutput(format, output);
  const bytes = typeof output === "string" ? new TextEncoder().encode(output) : output;
  return new Blob([bytes as BlobPart], { type: formatById(format).mime });
}

export async function exportDocument({
  format,
  editor,
  title,
  settings,
}: {
  format: ExportFormatId;
  editor: Editor;
  title: string;
  settings: PageSettings;
}) {
  const blob = await render(format, editor, title, settings);
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: `${safeFilename(title)}.${formatById(format).extension}` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Prints the paginated PDF (same pages, headers, footers and numbers as the export).
 * The window is opened before the async work so popup blockers treat it as user-initiated.
 */
export async function printDocument({ editor, title, settings }: { editor: Editor; title: string; settings: PageSettings }) {
  const win = window.open("", "_blank");
  try {
    const blob = await render("pdf", editor, title, settings);
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    win?.close();
    throw err;
  }
}
