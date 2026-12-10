import type { Content, ContentText, TDocumentDefinitions } from "pdfmake/interfaces";
import { pageNumberFor, paperSize, type PageSettings } from "../page-settings";
import {
  BLOCK_COLOR,
  BLOCK_FONT_SIZE,
  INDENT_IN,
  base64,
  blockAlign,
  blockIndent,
  blockKind,
  blockLineHeight,
  contentWidthPx,
  imageDisplaySize,
  isEmptyRegion,
  plainText,
  textStyle,
  type ExportInput,
  type Node,
} from "./model";

/**
 * PDF via pdfmake. Pages, margins, page breaks, headers/footers (incl. a different first page)
 * and page numbers are laid out by pdfmake itself, so numbers always match the real pages.
 * Fonts: everything is set in Roboto (the font bundled with pdfmake) — other font families
 * are not embedded.
 */

const PT_PER_IN = 72;
const pt = (inches: number) => inches * PT_PER_IN;
const pxToPt = (px: number) => px * 0.75;

export async function toPdf(input: ExportInput): Promise<Uint8Array> {
  const definition = buildPdfDefinition(input);
  const pdfMake = (await import("pdfmake/build/pdfmake")).default;
  const vfs = (await import("pdfmake/build/vfs_fonts")).default;
  pdfMake.addVirtualFileSystem(vfs);
  const buffer = await pdfMake.createPdf(definition).getBuffer();
  return new Uint8Array(buffer);
}

type Ctx = { input: ExportInput; maxImageWidthPt: number };

export function buildPdfDefinition(input: ExportInput): TDocumentDefinitions {
  const { settings } = input;
  const ctx: Ctx = { input, maxImageWidthPt: pxToPt(contentWidthPx(settings)) };
  const paper = paperSize(settings);
  const m = settings.margins;

  // Make room for the header/footer so they never overlap the body text.
  const headerHeight = Math.max(estimateHeight(input.header.default), estimateHeight(input.header.first)) + numberRowHeight(settings, "top");
  const footerHeight = Math.max(estimateHeight(input.footer.default), estimateHeight(input.footer.first)) + numberRowHeight(settings, "bottom");
  const top = Math.max(pt(m.top), headerHeight ? pt(settings.header.distance) + headerHeight + 9 : 0);
  const bottom = Math.max(pt(m.bottom), footerHeight ? pt(settings.footer.distance) + footerHeight + 9 : 0);

  const pageColor = settings.pageColor.toLowerCase() !== "#ffffff" ? settings.pageColor : null;
  const [vertical, align] = settings.pageNumbers.position.split("-") as ["top" | "bottom", "left" | "center" | "right"];

  const region = (which: "header" | "footer", currentPage: number): Content => {
    const index = currentPage - 1;
    const json = settings.differentFirstPage && index === 0 ? input[which].first : input[which].default;
    const number = pageNumberFor(settings, index);
    const numberHere = number !== null && (vertical === "top") === (which === "header");
    const stack: Content[] = [];
    if (numberHere && which === "header") stack.push({ text: String(number), alignment: align, fontSize: 10 });
    if (json && !isEmptyRegion(json)) stack.push(...blocks(json.content ?? [], ctx));
    if (numberHere && which === "footer") stack.push({ text: String(number), alignment: align, fontSize: 10 });
    if (!stack.length) return "";
    const height = which === "header" ? headerHeight : footerHeight;
    return {
      stack,
      margin:
        which === "header"
          ? [pt(m.left), pt(settings.header.distance), pt(m.right), 0]
          : [pt(m.left), Math.max(0, bottom - pt(settings.footer.distance) - height), pt(m.right), 0],
    };
  };

  const content = blocks(input.doc.content ?? [], ctx);

  return {
    info: { title: input.title, creator: "Ajaia Docs", producer: "Ajaia Docs" },
    pageSize: "LETTER",
    pageOrientation: settings.orientation,
    pageMargins: [pt(m.left), top, pt(m.right), bottom],
    defaultStyle: { font: "Roboto", fontSize: BLOCK_FONT_SIZE.normal, lineHeight: 1.15 },
    ...(pageColor
      ? { background: () => ({ canvas: [{ type: "rect", x: 0, y: 0, w: pt(paper.width), h: pt(paper.height), color: pageColor }] }) }
      : {}),
    header: (currentPage) => region("header", currentPage),
    footer: (currentPage) => region("footer", currentPage),
    content: content.length ? content : [{ text: "" }],
  };
}

function numberRowHeight(settings: PageSettings, vertical: "top" | "bottom") {
  return settings.pageNumbers.enabled && settings.pageNumbers.position.startsWith(vertical) ? 14 : 0;
}

/** Rough height of a header/footer in pt (one line per block, plus images). */
function estimateHeight(node: Node | null): number {
  if (!node || isEmptyRegion(node)) return 0;
  let height = 0;
  const visit = (n: Node) => {
    if (n.type === "paragraph" || n.type === "heading") {
      const lines = Math.max(1, plainText(n).split("\n").length);
      height += lines * BLOCK_FONT_SIZE[blockKind(n)] * 1.4;
      return;
    }
    if (n.type === "image") height += 60;
    n.content?.forEach(visit);
  };
  node.content?.forEach(visit);
  return height;
}

/* ------------------------------------------------------------------ blocks */

function blocks(nodes: Node[], ctx: Ctx, indentPt = 0): Content[] {
  const out: Content[] = [];
  let breakBefore = false;
  for (const node of nodes) {
    if (node.type === "pageBreak") {
      breakBefore = true;
      continue;
    }
    const converted = block(node, ctx, indentPt);
    if (!converted) continue;
    if (breakBefore) {
      (converted as { pageBreak?: string }).pageBreak = "before";
      breakBefore = false;
    }
    out.push(converted);
  }
  if (breakBefore) out.push({ text: "", pageBreak: "after" });
  return out;
}

function block(node: Node, ctx: Ctx, indentPt: number): Content | null {
  switch (node.type) {
    case "paragraph":
    case "heading":
      return paragraph(node, ctx, indentPt);

    case "codeBlock":
      return {
        text: plainText(node),
        preserveLeadingSpaces: true,
        background: "#f1f1f1",
        margin: [indentPt, 0, 0, 7],
      };

    case "blockquote":
      return { stack: blocks(node.content ?? [], ctx), margin: [indentPt + 18, 0, 0, 0], color: "#555555" };

    case "bulletList":
    case "orderedList":
      return {
        [node.type === "bulletList" ? "ul" : "ol"]: (node.content ?? []).map((item) => listItemContent(item, ctx)),
        ...(node.type === "orderedList" ? { start: Number(node.attrs?.start) || 1 } : {}),
        margin: [indentPt, 0, 0, 7],
      } as Content;

    case "taskList":
      return {
        stack: (node.content ?? []).map((item) => ({
          columns: [
            { width: 14, canvas: checkbox(item.attrs?.checked === true) },
            { width: "*", stack: [listItemContent(item, ctx, item.attrs?.checked === true)] },
          ],
          columnGap: 4,
        })),
        margin: [indentPt, 0, 0, 7],
      };

    case "table":
      return table(node, ctx, indentPt);

    case "image": {
      const image = imageContent(node, ctx);
      return image ? { ...image, margin: [indentPt, 0, 0, 7] } : null;
    }

    case "horizontalRule":
      return {
        canvas: [{ type: "line", x1: 0, y1: 0, x2: ctx.maxImageWidthPt - indentPt, y2: 0, lineWidth: 0.75, lineColor: "#bdbdbd" }],
        margin: [indentPt, 6, 0, 10],
      };

    default:
      return node.content ? { stack: blocks(node.content, ctx, indentPt) } : null;
  }
}

function listItemContent(item: Node, ctx: Ctx, strike = false): Content {
  const children = (item.content ?? []).map((child) => {
    const c = block(child, ctx, 0);
    if (c && strike && (child.type === "paragraph" || child.type === "heading")) {
      return { ...(c as ContentText), decoration: "lineThrough", color: "#888888" } as Content;
    }
    return c;
  });
  const content = children.filter((c): c is Content => c !== null);
  return content.length === 1 ? content[0] : { stack: content };
}

function checkbox(checked: boolean) {
  const box = { type: "rect" as const, x: 0, y: 2, w: 9, h: 9, lineWidth: 0.8, lineColor: "#555555" };
  return checked
    ? [
        box,
        { type: "polyline" as const, points: [{ x: 1.8, y: 6.5 }, { x: 4, y: 9 }, { x: 8, y: 3.5 }], lineWidth: 1.2, lineColor: "#dc2626" },
      ]
    : [box];
}

function paragraph(node: Node, ctx: Ctx, indentPt: number): Content {
  const kind = blockKind(node);
  const size = BLOCK_FONT_SIZE[kind];
  const isHeading = kind.startsWith("h");
  return {
    text: inline(node.content ?? []),
    fontSize: size,
    lineHeight: blockLineHeight(node),
    alignment: blockAlign(node),
    ...(BLOCK_COLOR[kind] ? { color: `#${BLOCK_COLOR[kind]}` } : {}),
    ...(kind === "h6" ? { italics: true } : {}),
    margin: [indentPt + pt(blockIndent(node) * INDENT_IN), isHeading ? size * 0.9 : 0, 0, kind === "subtitle" ? 12 : isHeading ? 4 : 7],
  };
}

function inline(nodes: Node[]): ContentText["text"] {
  const parts: (string | ContentText)[] = [];
  for (const node of nodes) {
    if (node.type === "hardBreak") {
      parts.push("\n");
      continue;
    }
    if (node.type === "image") {
      // pdfmake can't place images inside a text run; keep the alt text.
      if (node.attrs?.alt) parts.push(`[${node.attrs.alt}]`);
      continue;
    }
    if (node.type !== "text" || !node.text) continue;
    const s = textStyle(node);
    const decoration = [s.underline || s.href ? "underline" : null, s.strike ? "lineThrough" : null].filter(Boolean) as (
      | "underline"
      | "lineThrough"
    )[];
    parts.push({
      text: node.text,
      ...(s.bold ? { bold: true } : {}),
      ...(s.italic ? { italics: true } : {}),
      ...(decoration.length ? { decoration } : {}),
      ...(s.color ? { color: `#${s.color}` } : s.href ? { color: "#1155cc" } : {}),
      ...(s.highlight ? { background: `#${s.highlight}` } : {}),
      ...(s.fontSize ? { fontSize: s.fontSize } : {}),
      ...(s.superscript ? { sup: true } : {}),
      ...(s.subscript ? { sub: true } : {}),
      ...(s.href ? { link: s.href } : {}),
      ...(s.code ? { background: "#f1f1f1" } : {}),
    });
  }
  return parts.length ? parts : "";
}

function imageContent(node: Node, ctx: Ctx) {
  const image = ctx.input.images.get(String(node.attrs?.src ?? ""));
  if (!image) return node.attrs?.alt ? { text: `[${node.attrs.alt}]`, italics: true, color: "#888888" } : null;
  const size = imageDisplaySize(node, image, ctx.maxImageWidthPt / 0.75);
  return {
    image: `data:${image.mime};base64,${base64(image.data)}`,
    width: pxToPt(size.width),
    height: pxToPt(size.height),
  };
}

function table(node: Node, ctx: Ctx, indentPt: number): Content {
  const rows = node.content ?? [];
  const columnCount = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + (Number(c.attrs?.colspan) || 1), 0)));
  const body = rows.map((row) => {
    const cells: Content[] = [];
    for (const cell of row.content ?? []) {
      const span = Math.min(columnCount - cells.length, Math.max(1, Number(cell.attrs?.colspan) || 1));
      const header = cell.type === "tableHeader";
      cells.push({
        stack: blocks(cell.content ?? [], ctx),
        ...(span > 1 ? { colSpan: span } : {}),
        ...(header ? { fillColor: "#f3f3f3", bold: true } : {}),
      } as Content);
      for (let i = 1; i < span; i++) cells.push({ text: "" });
    }
    while (cells.length < columnCount) cells.push({ text: "" });
    return cells.slice(0, columnCount);
  });
  const headerRows = rows.length && (rows[0].content ?? []).every((c) => c.type === "tableHeader") ? 1 : 0;
  return {
    table: { headerRows, widths: Array.from({ length: columnCount }, () => "*"), body },
    layout: {
      hLineColor: () => "#9e9e9e",
      vLineColor: () => "#9e9e9e",
      hLineWidth: () => 0.75,
      vLineWidth: () => 0.75,
      paddingLeft: () => 6,
      paddingRight: () => 6,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [indentPt, 4, 0, 10],
  };
}
