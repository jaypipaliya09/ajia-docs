import { pageNumberFor, paperSize } from "../page-settings";
import {
  BLOCK_COLOR,
  BLOCK_FONT_SIZE,
  INDENT_IN,
  blockAlign,
  blockIndent,
  blockKind,
  blockLineHeight,
  contentWidthPx,
  imageDisplaySize,
  isEmptyRegion,
  plainText,
  textStyle,
  type Align,
  type ExportInput,
  type Node,
} from "./model";

/**
 * Rich Text Format (RTF 1.9), readable by Word, LibreOffice, Pages and WordPad.
 * Keeps fonts, sizes, colours, highlight, emphasis, links, alignment, spacing, indents, lists,
 * tables, images (PNG/JPEG), page breaks, page setup, headers/footers and PAGE fields.
 */

const twips = (inches: number) => Math.round(inches * 1440);
const ALIGN: Record<Align, string> = { left: "\\ql", center: "\\qc", right: "\\qr", justify: "\\qj" };

class Tables {
  fonts = ["Arial", "Courier New"];
  colors: string[] = []; // hex without '#'; RTF index = position + 1

  font(name: string | null) {
    if (!name) return 0;
    const i = this.fonts.findIndex((f) => f.toLowerCase() === name.toLowerCase());
    if (i >= 0) return i;
    this.fonts.push(name);
    return this.fonts.length - 1;
  }

  color(hex: string) {
    const i = this.colors.indexOf(hex);
    if (i >= 0) return i + 1;
    this.colors.push(hex);
    return this.colors.length;
  }
}

/** Escapes text; non-ASCII as \uN? (UTF-16 code units, signed). */
export function rtfEscape(text: string) {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === "\\" || ch === "{" || ch === "}") out += "\\" + ch;
    else if (ch === "\n") out += "\\line ";
    else if (ch === "\t") out += "\\tab ";
    else if (code < 0x20) continue;
    else if (code < 0x80) out += ch;
    else {
      for (const unit of String.fromCodePoint(code).split("")) {
        const u = unit.charCodeAt(0);
        out += `\\u${u > 0x7fff ? u - 0x10000 : u}?`;
      }
    }
  }
  return out;
}

type Ctx = { input: ExportInput; t: Tables; inTable: boolean; maxImageWidthPx: number };

export async function toRtf(input: ExportInput): Promise<string> {
  const { settings } = input;
  const t = new Tables();
  const ctx: Ctx = { input, t, inTable: false, maxImageWidthPx: contentWidthPx(settings) };
  const paper = paperSize(settings);
  const m = settings.margins;

  const body = blocks(input.doc.content ?? [], ctx, 0);

  const [vertical, align] = settings.pageNumbers.position.split("-") as ["top" | "bottom", Align];
  const titlePage = settings.differentFirstPage || (settings.pageNumbers.enabled && !settings.pageNumbers.showOnFirstPage);
  const region = (which: "header" | "footer", first: boolean) => {
    const json = first && settings.differentFirstPage ? input[which].first : input[which].default;
    const withNumber = pageNumberFor(settings, first ? 0 : 1) !== null && (vertical === "top") === (which === "header");
    const number = withNumber ? `\\pard\\plain${ALIGN[align]}\\f0\\fs20 {\\field{\\*\\fldinst{PAGE}}{\\fldrslt 1}}\\par\n` : "";
    const content = json && !isEmptyRegion(json) ? blocks(json.content ?? [], ctx, 0) : "";
    if (!number && !content) return "";
    const group = `${which}${first ? "f" : ""}`;
    return `{\\${group} ${which === "header" ? number + content : content + number}}\n`;
  };
  const regions =
    region("header", false) + region("footer", false) + (titlePage ? region("header", true) + region("footer", true) : "");

  const fonttbl = `{\\fonttbl${t.fonts.map((f, i) => `{\\f${i}\\fnil ${rtfEscape(f)};}`).join("")}}`;
  const colortbl = `{\\colortbl;${t.colors
    .map((hex) => `\\red${parseInt(hex.slice(0, 2), 16)}\\green${parseInt(hex.slice(2, 4), 16)}\\blue${parseInt(hex.slice(4, 6), 16)};`)
    .join("")}}`;
  const info = `{\\info{\\title ${rtfEscape(input.title)}}}`;
  const section =
    `\\paperw${twips(paper.width)}\\paperh${twips(paper.height)}` +
    `\\margl${twips(m.left)}\\margr${twips(m.right)}\\margt${twips(m.top)}\\margb${twips(m.bottom)}` +
    `${settings.orientation === "landscape" ? "\\landscape" : ""}` +
    `\\sectd\\headery${twips(settings.header.distance)}\\footery${twips(settings.footer.distance)}` +
    `\\pgnstarts${settings.pageNumbers.startAt}\\pgnrestart${titlePage ? "\\titlepg" : ""}`;

  return `{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1\n${fonttbl}\n${colortbl}\n${info}\n${section}\n${regions}${body}}\n`;
}

/* ------------------------------------------------------------------ blocks */

function blocks(nodes: Node[], ctx: Ctx, indentIn: number): string {
  let out = "";
  let breakBefore = false;
  for (const node of nodes) {
    if (node.type === "pageBreak") {
      breakBefore = !ctx.inTable;
      continue;
    }
    const converted = block(node, ctx, indentIn);
    if (!converted) continue;
    if (breakBefore) out += "\\page\n";
    breakBefore = false;
    out += converted;
  }
  if (breakBefore) out += "\\page\n";
  return out;
}

function pard(ctx: Ctx) {
  return `\\pard\\plain${ctx.inTable ? "\\intbl" : ""}`;
}

function block(node: Node, ctx: Ctx, indentIn: number): string {
  const { t } = ctx;
  switch (node.type) {
    case "paragraph":
    case "heading":
      return paragraph(node, ctx, indentIn, "");

    case "codeBlock":
      return `${pard(ctx)}\\li${twips(indentIn)}\\sa132\\f1\\fs20 ${rtfEscape(plainText(node))}\\par\n`;

    case "blockquote":
      return blocks(node.content ?? [], ctx, indentIn + INDENT_IN);

    case "bulletList":
    case "orderedList":
    case "taskList": {
      const start = Number(node.attrs?.start) || 1;
      return (node.content ?? [])
        .map((item, i) => {
          const marker =
            node.type === "orderedList"
              ? `${start + i}.`
              : node.type === "taskList"
                ? item.attrs?.checked
                  ? "\u2612"
                  : "\u2610"
                : ["\u2022", "\u25e6", "\u25aa"][Math.round(indentIn / INDENT_IN) % 3];
          const [first, ...rest] = item.content ?? [];
          const itemIndent = indentIn + INDENT_IN;
          const head = first ? paragraph(first, ctx, itemIndent, `${rtfEscape(marker)}\\tab `, true) : "";
          return head + blocks(rest, ctx, itemIndent);
        })
        .join("");
    }

    case "table":
      return ctx.inTable ? "" : table(node, ctx, indentIn);

    case "image": {
      const pict = picture(node, ctx);
      return pict ? `${pard(ctx)}\\li${twips(indentIn)}\\sa132 ${pict}\\par\n` : "";
    }

    case "horizontalRule":
      return `${pard(ctx)}\\li${twips(indentIn)}\\brdrb\\brdrs\\brdrw10\\brdrcf${t.color("bdbdbd")}\\brsp20\\sa132\\par\n`;

    default:
      return node.content ? blocks(node.content, ctx, indentIn) : "";
  }
}

function paragraph(node: Node, ctx: Ctx, indentIn: number, prefix: string, hanging = false): string {
  const kind = blockKind(node);
  const size = BLOCK_FONT_SIZE[kind];
  const color = BLOCK_COLOR[kind];
  const left = twips(indentIn + blockIndent(node) * INDENT_IN);
  const heading = kind.startsWith("h") ? `\\outlinelevel${Number(kind.slice(1)) - 1}\\sb${kind === "h1" ? 400 : 320}\\sa120` : "\\sa132";
  const lineHeight = Math.round(240 * blockLineHeight(node));
  const props =
    `${pard(ctx)}${ALIGN[blockAlign(node)]}\\li${left}${hanging ? `\\fi-${twips(0.25)}` : ""}${heading}` +
    `\\sl${lineHeight}\\slmult1\\f0\\fs${size * 2}${color ? `\\cf${ctx.t.color(color)}` : ""}${kind === "h6" ? "\\i" : ""}`;
  return `${props} ${prefix}${inline(node.content ?? [], ctx)}\\par\n`;
}

function inline(nodes: Node[], ctx: Ctx): string {
  const { t } = ctx;
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "\\line ";
      if (node.type === "image") return picture(node, ctx) ?? "";
      if (node.type !== "text" || !node.text) return "";
      const s = textStyle(node);
      let fmt = "";
      if (s.bold) fmt += "\\b";
      if (s.italic) fmt += "\\i";
      if (s.underline || s.href) fmt += "\\ul";
      if (s.strike) fmt += "\\strike";
      if (s.superscript) fmt += "\\super";
      if (s.subscript) fmt += "\\sub";
      const color = s.color ?? (s.href ? "1155cc" : null);
      if (color) fmt += `\\cf${t.color(color)}`;
      if (s.highlight) fmt += `\\chcbpat${t.color(s.highlight)}`;
      if (s.code) fmt += "\\f1";
      else if (s.fontFamily) fmt += `\\f${t.font(s.fontFamily)}`;
      if (s.fontSize) fmt += `\\fs${Math.round(s.fontSize * 2)}`;
      const run = `{${fmt} ${rtfEscape(node.text)}}`;
      return s.href ? `{\\field{\\*\\fldinst{HYPERLINK "${s.href.replace(/["\\{}]/g, "")}"}}{\\fldrslt ${run}}}` : run;
    })
    .join("");
}

function picture(node: Node, ctx: Ctx): string | null {
  const image = ctx.input.images.get(String(node.attrs?.src ?? ""));
  if (!image) return null;
  const size = imageDisplaySize(node, image, ctx.maxImageWidthPx);
  let hex = "";
  for (let i = 0; i < image.data.length; i++) {
    hex += image.data[i].toString(16).padStart(2, "0");
    if (i % 64 === 63) hex += "\n";
  }
  return (
    `{\\pict${image.mime === "image/png" ? "\\pngblip" : "\\jpegblip"}` +
    `\\picw${image.width}\\pich${image.height}\\picwgoal${size.width * 15}\\pichgoal${size.height * 15}\n${hex}}`
  );
}

function table(node: Node, ctx: Ctx, indentIn: number): string {
  const rows = node.content ?? [];
  const columnCount = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + (Number(c.attrs?.colspan) || 1), 0)));
  const width = twips(contentWidthPx(ctx.input.settings) / 96 - indentIn);
  const columnWidth = Math.floor(width / columnCount);
  const border = "\\clbrdrt\\brdrs\\brdrw10\\clbrdrl\\brdrs\\brdrw10\\clbrdrb\\brdrs\\brdrw10\\clbrdrr\\brdrs\\brdrw10";
  const shade = ctx.t.color("f3f3f3");

  let out = "";
  for (const row of rows) {
    let edge = twips(indentIn);
    let defs = `\\trowd\\trgaph108\\trleft${twips(indentIn)}`;
    let cells = "";
    for (const cell of row.content ?? []) {
      const span = Math.max(1, Number(cell.attrs?.colspan) || 1);
      edge += columnWidth * span;
      defs += `${border}${cell.type === "tableHeader" ? `\\clcbpat${shade}` : ""}\\cellx${edge}`;
      ctx.inTable = true;
      let content = blocks(cell.content ?? [], ctx, 0);
      ctx.inTable = false;
      if (!content) content = "\\pard\\plain\\intbl\\par\n";
      // The last paragraph in a cell ends with \cell instead of \par.
      cells += content.replace(/\\par\n$/, "\\cell\n");
    }
    out += `${defs}\n${cells}\\row\n`;
  }
  return out + "\\pard\\plain\\sa132\\par\n";
}
