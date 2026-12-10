import JSZip from "jszip";
import { paperSize } from "../page-settings";
import {
  BLOCK_COLOR,
  BLOCK_FONT_SIZE,
  INDENT_IN,
  blockAlign,
  blockIndent,
  blockKind,
  blockLineHeight,
  contentWidthPx,
  escapeXml,
  imageDisplaySize,
  isEmptyRegion,
  plainText,
  textStyle,
  type ExportInput,
  type Node,
  type TextStyle,
  type BlockKind,
} from "./model";

/**
 * OpenDocument Text (ODF 1.3) for LibreOffice / Word / Google Docs.
 * Page layout, header/footer (with a separate first page), page-number fields and start number,
 * page breaks, text formatting, lists, tables, links and embedded images.
 */

const NS =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ' +
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" ' +
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ' +
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" ' +
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ' +
  'xmlns:xlink="http://www.w3.org/1999/xlink" ' +
  'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
  'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" ' +
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" ' +
  'office:version="1.3"';

class Styles {
  private auto = new Map<string, string>(); // xml -> name
  private list: string[] = [];
  fonts = new Set<string>(["Arial", "Courier New"]);

  add(family: "paragraph" | "text" | "table" | "table-column" | "table-cell", props: string, extra = "") {
    const key = `${family}|${extra}|${props}`;
    let name = this.auto.get(key);
    if (!name) {
      name = `${family[0].toUpperCase()}${this.auto.size + 1}`;
      this.auto.set(key, name);
      this.list.push(`<style:style style:name="${name}" style:family="${family}" ${extra}>${props}</style:style>`);
    }
    return name;
  }

  xml() {
    return this.list.join("");
  }
}

type Ctx = {
  input: ExportInput;
  styles: Styles;
  images: { name: string; data: Uint8Array; mime: string }[];
  imageIds: Map<string, string>;
  maxImageWidthPx: number;
  /** Whether the next paragraph should start a new page. */
  pageBreak: boolean;
  tableCount: { value: number };
};

export async function toOdt(input: ExportInput): Promise<Uint8Array> {
  const styles = new Styles();
  const ctx: Ctx = {
    input,
    styles,
    images: [],
    imageIds: new Map(),
    maxImageWidthPx: contentWidthPx(input.settings),
    pageBreak: false,
    tableCount: { value: 0 },
  };

  const body = blocks(input.doc.content ?? [], ctx, 0) || "<text:p/>";
  const masterPage = masterPageXml(ctx);

  const zip = new JSZip();
  // The mimetype must be the first entry and stored uncompressed.
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  const fontDecls = `<office:font-face-decls>${[...styles.fonts]
    .map((f) => `<style:font-face style:name="${escapeXml(f)}" svg:font-family="'${escapeXml(f)}'"/>`)
    .join("")}</office:font-face-decls>`;

  zip.file(
    "content.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-content ${NS}>${fontDecls}<office:automatic-styles>${styles.xml()}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
  );
  zip.file("styles.xml", stylesXml(input, fontDecls, masterPage));
  zip.file(
    "meta.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta ${NS}><office:meta><dc:title>${escapeXml(input.title)}</dc:title><meta:generator>Ajaia Docs</meta:generator><dc:date>${input.date}</dc:date></office:meta></office:document-meta>`,
  );
  for (const img of ctx.images) zip.file(img.name, img.data);
  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">` +
      `<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>` +
      `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
      `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>` +
      `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>` +
      ctx.images.map((i) => `<manifest:file-entry manifest:full-path="${i.name}" manifest:media-type="${i.mime}"/>`).join("") +
      `</manifest:manifest>`,
  );

  return zip.generateAsync({ type: "uint8array", mimeType: "application/vnd.oasis.opendocument.text" });
}

/* ------------------------------------------------------------------ page layout, header, footer */

function masterPageXml(ctx: Ctx) {
  const { settings, header, footer } = ctx.input;
  const [vertical, align] = settings.pageNumbers.position.split("-") as ["top" | "bottom", string];
  const numbers = settings.pageNumbers.enabled;
  const numberPara = `<text:p text:style-name="${align === "center" ? "PageNumberCenter" : align === "right" ? "PageNumberRight" : "PageNumberLeft"}"><text:page-number text:select-page="current">1</text:page-number></text:p>`;

  const region = (which: "header" | "footer", json: Node | null, withNumber: boolean) => {
    const local: Ctx = { ...ctx, pageBreak: false };
    const content = json && !isEmptyRegion(json) ? blocks(json.content ?? [], local, 0) : "";
    const number = withNumber && (vertical === "top") === (which === "header") ? numberPara : "";
    const inner = which === "header" ? number + content : content + number;
    return inner;
  };

  const defHeader = region("header", header.default, numbers);
  const defFooter = region("footer", footer.default, numbers);
  const firstDiffers = settings.differentFirstPage || (numbers && !settings.pageNumbers.showOnFirstPage);
  const firstNumbers = numbers && settings.pageNumbers.showOnFirstPage;
  const firstHeader = region("header", settings.differentFirstPage ? header.first : header.default, firstNumbers);
  const firstFooter = region("footer", settings.differentFirstPage ? footer.first : footer.default, firstNumbers);

  const headerXml = defHeader || (firstDiffers && firstHeader)
    ? `<style:header>${defHeader || "<text:p/>"}</style:header>${firstDiffers ? `<style:header-first${firstHeader ? "" : ' style:display="false"'}>${firstHeader || "<text:p/>"}</style:header-first>` : ""}`
    : "";
  const footerXml = defFooter || (firstDiffers && firstFooter)
    ? `<style:footer>${defFooter || "<text:p/>"}</style:footer>${firstDiffers ? `<style:footer-first${firstFooter ? "" : ' style:display="false"'}>${firstFooter || "<text:p/>"}</style:footer-first>` : ""}`
    : "";
  return `<style:master-page style:name="Standard" style:page-layout-name="PL1">${headerXml}${footerXml}</style:master-page>`;
}

function stylesXml(input: ExportInput, fontDecls: string, masterPage: string) {
  const { settings } = input;
  const paper = paperSize(settings);
  const m = settings.margins;
  // ODF puts header/footer inside the margin; header distance = margin top - header min height.
  const headerMargin = Math.max(0.1, m.top - settings.header.distance - 0.2);
  const footerMargin = Math.max(0.1, m.bottom - settings.footer.distance - 0.2);
  const pageColor = settings.pageColor.toLowerCase() !== "#ffffff" ? ` fo:background-color="${settings.pageColor}"` : "";
  const heading = (level: number) => {
    const kind = `h${level}` as BlockKind;
    const color = BLOCK_COLOR[kind] ? ` fo:color="#${BLOCK_COLOR[kind]}"` : "";
    return `<style:style style:name="Heading_20_${level}" style:display-name="Heading ${level}" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:default-outline-level="${level}"><style:paragraph-properties fo:margin-top="${level === 1 ? "0.28in" : "0.22in"}" fo:margin-bottom="0.08in" fo:keep-with-next="always"/><style:text-properties fo:font-size="${BLOCK_FONT_SIZE[kind]}pt"${color}${level === 6 ? ' fo:font-style="italic"' : ""}/></style:style>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS}>${fontDecls}<office:styles>
<style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.0833in" fo:line-height="115%"/><style:text-properties style:font-name="Arial" fo:font-size="11pt" fo:language="en" fo:country="US"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph"/>
${[1, 2, 3, 4, 5, 6].map(heading).join("")}
<style:style style:name="Title" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.04in"/><style:text-properties fo:font-size="${BLOCK_FONT_SIZE.title}pt"/></style:style>
<style:style style:name="Subtitle" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.17in"/><style:text-properties fo:font-size="${BLOCK_FONT_SIZE.subtitle}pt" fo:color="#${BLOCK_COLOR.subtitle}"/></style:style>
<style:style style:name="PageNumberLeft" style:family="paragraph"><style:paragraph-properties fo:text-align="start" fo:margin-bottom="0in"/><style:text-properties fo:font-size="10pt"/></style:style>
<style:style style:name="PageNumberCenter" style:family="paragraph"><style:paragraph-properties fo:text-align="center" fo:margin-bottom="0in"/><style:text-properties fo:font-size="10pt"/></style:style>
<style:style style:name="PageNumberRight" style:family="paragraph"><style:paragraph-properties fo:text-align="end" fo:margin-bottom="0in"/><style:text-properties fo:font-size="10pt"/></style:style>
<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#1155cc" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>
<text:list-style style:name="Bullets">${Array.from({ length: 9 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${["●", "○", "■"][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.25in" fo:margin-left="${(i + 1) * INDENT_IN}in"/></style:list-level-properties></text:list-level-style-bullet>`).join("")}</text:list-style>
<text:list-style style:name="Numbers">${Array.from({ length: 9 }, (_, i) => `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${["1", "a", "i"][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.25in" fo:margin-left="${(i + 1) * INDENT_IN}in"/></style:list-level-properties></text:list-level-style-number>`).join("")}</text:list-style>
</office:styles>
<office:automatic-styles>
<style:page-layout style:name="PL1"><style:page-layout-properties fo:page-width="${paper.width}in" fo:page-height="${paper.height}in" style:print-orientation="${settings.orientation}" fo:margin-top="${settings.header.distance}in" fo:margin-bottom="${settings.footer.distance}in" fo:margin-left="${m.left}in" fo:margin-right="${m.right}in"${pageColor}/>
<style:header-style><style:header-footer-properties fo:min-height="0.2in" fo:margin-bottom="${headerMargin}in" style:dynamic-spacing="true"/></style:header-style>
<style:footer-style><style:header-footer-properties fo:min-height="0.2in" fo:margin-top="${footerMargin}in" style:dynamic-spacing="true"/></style:footer-style>
</style:page-layout>
</office:automatic-styles>
<office:master-styles>${masterPage}</office:master-styles>
</office:document-styles>`;
}

/* ------------------------------------------------------------------ blocks */

function blocks(nodes: Node[], ctx: Ctx, indentIn: number): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "pageBreak") {
      ctx.pageBreak = true;
      continue;
    }
    out += block(node, ctx, indentIn);
  }
  if (ctx.pageBreak) {
    out += paraWithBreak(ctx, "");
  }
  return out;
}

/** An empty paragraph that carries a pending page break (for breaks before tables / at the end). */
function paraWithBreak(ctx: Ctx, inner: string) {
  ctx.pageBreak = false;
  const name = ctx.styles.add("paragraph", `<style:paragraph-properties fo:break-before="page"/>`, 'style:parent-style-name="Standard"');
  return `<text:p text:style-name="${name}">${inner}</text:p>`;
}

function block(node: Node, ctx: Ctx, indentIn: number): string {
  switch (node.type) {
    case "paragraph":
    case "heading":
      return paragraph(node, ctx, indentIn);

    case "codeBlock": {
      const breakProp = takeBreak(ctx);
      const name = ctx.styles.add(
        "paragraph",
        `<style:paragraph-properties fo:background-color="#f1f1f1" fo:margin-left="${indentIn}in"${breakProp}/><style:text-properties style:font-name="Courier New" fo:font-size="10pt"/>`,
        'style:parent-style-name="Standard"',
      );
      return `<text:p text:style-name="${name}">${textXml(plainText(node))}</text:p>`;
    }

    case "blockquote":
      return blocks(node.content ?? [], ctx, indentIn + INDENT_IN);

    case "bulletList":
    case "orderedList": {
      const pre = ctx.pageBreak ? paraWithBreak(ctx, "") : "";
      const start = Number(node.attrs?.start) || 1;
      const items = (node.content ?? [])
        .map((item, i) => {
          const startAttr = node.type === "orderedList" && i === 0 && start !== 1 ? ` text:start-value="${start}"` : "";
          return `<text:list-item${startAttr}>${listItemContent(item, ctx)}</text:list-item>`;
        })
        .join("");
      return `${pre}<text:list text:style-name="${node.type === "bulletList" ? "Bullets" : "Numbers"}">${items}</text:list>`;
    }

    case "taskList":
      return (node.content ?? [])
        .map((item) => {
          const [first, ...rest] = item.content ?? [];
          const box = item.attrs?.checked ? "☒ " : "☐ ";
          const head = first ? paragraph(first, ctx, indentIn + INDENT_IN, box) : "";
          return head + blocks(rest, ctx, indentIn + INDENT_IN);
        })
        .join("");

    case "table":
      return table(node, ctx, indentIn);

    case "image": {
      const frame = imageFrame(node, ctx);
      if (!frame) return "";
      const breakProp = takeBreak(ctx);
      const name = ctx.styles.add("paragraph", `<style:paragraph-properties fo:margin-left="${indentIn}in"${breakProp}/>`, 'style:parent-style-name="Standard"');
      return `<text:p text:style-name="${name}">${frame}</text:p>`;
    }

    case "horizontalRule": {
      const breakProp = takeBreak(ctx);
      const name = ctx.styles.add(
        "paragraph",
        `<style:paragraph-properties fo:border-bottom="0.75pt solid #bdbdbd" fo:padding-bottom="0.02in" fo:margin-left="${indentIn}in"${breakProp}/>`,
        'style:parent-style-name="Standard"',
      );
      return `<text:p text:style-name="${name}"/>`;
    }

    default:
      return node.content ? blocks(node.content, ctx, indentIn) : "";
  }
}

function takeBreak(ctx: Ctx) {
  if (!ctx.pageBreak) return "";
  ctx.pageBreak = false;
  return ' fo:break-before="page"';
}

function listItemContent(item: Node, ctx: Ctx) {
  return (item.content ?? [])
    .map((child) => (child.type === "paragraph" || child.type === "heading" ? paragraph(child, ctx, 0) : block(child, ctx, 0)))
    .join("");
}

function paragraph(node: Node, ctx: Ctx, indentIn: number, prefix = ""): string {
  const kind = blockKind(node);
  const parent =
    kind === "title" ? "Title" : kind === "subtitle" ? "Subtitle" : kind.startsWith("h") ? `Heading_20_${kind.slice(1)}` : "Standard";
  const align = blockAlign(node);
  const props =
    `<style:paragraph-properties fo:text-align="${align === "left" ? "start" : align === "right" ? "end" : align}"` +
    ` fo:line-height="${Math.round(blockLineHeight(node) * 100)}%"` +
    ` fo:margin-left="${indentIn + blockIndent(node) * INDENT_IN}in"${takeBreak(ctx)}/>`;
  const name = ctx.styles.add("paragraph", props, `style:parent-style-name="${parent}"`);
  const tag = kind.startsWith("h") ? "text:h" : "text:p";
  const outline = kind.startsWith("h") ? ` text:outline-level="${kind.slice(1)}"` : "";
  return `<${tag} text:style-name="${name}"${outline}>${textXml(prefix)}${inline(node.content ?? [], ctx)}</${tag}>`;
}

/** Escapes text and keeps runs of spaces / tabs. */
function textXml(text: string) {
  return escapeXml(text)
    .replace(/\t/g, "<text:tab/>")
    .replace(/\n/g, "<text:line-break/>")
    .replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
}

function spanStyle(s: TextStyle, ctx: Ctx) {
  let props = "";
  if (s.bold) props += ' fo:font-weight="bold"';
  if (s.italic) props += ' fo:font-style="italic"';
  if (s.underline) props += ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"';
  if (s.strike) props += ' style:text-line-through-style="solid"';
  if (s.superscript) props += ' style:text-position="super 58%"';
  if (s.subscript) props += ' style:text-position="sub 58%"';
  if (s.color) props += ` fo:color="#${s.color}"`;
  if (s.highlight) props += ` fo:background-color="#${s.highlight}"`;
  if (s.code) props += ' style:font-name="Courier New"';
  else if (s.fontFamily) {
    ctx.styles.fonts.add(s.fontFamily);
    props += ` style:font-name="${escapeXml(s.fontFamily)}"`;
  }
  if (s.fontSize) props += ` fo:font-size="${s.fontSize}pt"`;
  return props ? ctx.styles.add("text", `<style:text-properties${props}/>`) : null;
}

function inline(nodes: Node[], ctx: Ctx): string {
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "<text:line-break/>";
      if (node.type === "image") return imageFrame(node, ctx) ?? "";
      if (node.type !== "text" || !node.text) return "";
      const s = textStyle(node);
      const style = spanStyle(s, ctx);
      let run = style ? `<text:span text:style-name="${style}">${textXml(node.text)}</text:span>` : textXml(node.text);
      if (s.href) {
        run = `<text:a xlink:type="simple" xlink:href="${escapeXml(s.href)}" text:style-name="Internet_20_link">${run}</text:a>`;
      }
      return run;
    })
    .join("");
}

function imageFrame(node: Node, ctx: Ctx): string | null {
  const src = String(node.attrs?.src ?? "");
  const image = ctx.input.images.get(src);
  if (!image) return null;
  let name = ctx.imageIds.get(src);
  if (!name) {
    name = `Pictures/image${ctx.imageIds.size + 1}.${image.mime === "image/png" ? "png" : "jpg"}`;
    ctx.imageIds.set(src, name);
    ctx.images.push({ name, data: image.data, mime: image.mime });
  }
  const size = imageDisplaySize(node, image, ctx.maxImageWidthPx);
  return (
    `<draw:frame draw:name="${escapeXml(String(node.attrs?.alt || name))}" text:anchor-type="as-char" svg:width="${(size.width / 96).toFixed(3)}in" svg:height="${(size.height / 96).toFixed(3)}in">` +
    `<draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
    (node.attrs?.alt ? `<svg:desc>${escapeXml(String(node.attrs.alt))}</svg:desc>` : "") +
    `</draw:frame>`
  );
}

function table(node: Node, ctx: Ctx, indentIn: number): string {
  const pre = ctx.pageBreak ? paraWithBreak(ctx, "") : "";
  const rows = node.content ?? [];
  const columnCount = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + (Number(c.attrs?.colspan) || 1), 0)));
  const widthIn = contentWidthPx(ctx.input.settings) / 96 - indentIn;
  const tableStyle = ctx.styles.add(
    "table",
    `<style:table-properties style:width="${widthIn.toFixed(3)}in" fo:margin-left="${indentIn}in" table:align="left"/>`,
  );
  const colStyle = ctx.styles.add("table-column", `<style:table-column-properties style:column-width="${(widthIn / columnCount).toFixed(3)}in"/>`);
  const cellStyle = ctx.styles.add("table-cell", `<style:table-cell-properties fo:border="0.75pt solid #9e9e9e" fo:padding="0.05in"/>`);
  const headStyle = ctx.styles.add(
    "table-cell",
    `<style:table-cell-properties fo:border="0.75pt solid #9e9e9e" fo:padding="0.05in" fo:background-color="#f3f3f3"/>`,
  );

  const body = rows
    .map((row) => {
      let cells = "";
      let used = 0;
      for (const cell of row.content ?? []) {
        const span = Math.min(columnCount - used, Math.max(1, Number(cell.attrs?.colspan) || 1));
        const rowSpan = Math.max(1, Number(cell.attrs?.rowspan) || 1);
        const local: Ctx = { ...ctx, pageBreak: false };
        const content = blocks(cell.content ?? [], local, 0) || "<text:p/>";
        cells +=
          `<table:table-cell table:style-name="${cell.type === "tableHeader" ? headStyle : cellStyle}" office:value-type="string"` +
          `${span > 1 ? ` table:number-columns-spanned="${span}"` : ""}${rowSpan > 1 ? ` table:number-rows-spanned="${rowSpan}"` : ""}>${content}</table:table-cell>`;
        for (let i = 1; i < span; i++) cells += "<table:covered-table-cell/>";
        used += span;
      }
      for (; used < columnCount; used++) cells += `<table:table-cell table:style-name="${cellStyle}"><text:p/></table:table-cell>`;
      return `<table:table-row>${cells}</table:table-row>`;
    })
    .join("");

  return `${pre}<table:table table:name="Table${++ctx.tableCount.value}" table:style-name="${tableStyle}"><table:table-column table:style-name="${colStyle}" table:number-columns-repeated="${columnCount}"/>${body}</table:table>`;
}
