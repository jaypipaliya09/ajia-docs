import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ILevelsOptions,
  type IParagraphOptions,
  type ParagraphChild,
} from "docx";
import { paperSize, pageNumberFor } from "../page-settings";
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

const TWIPS_PER_IN = 1440;
const twips = (inches: number) => Math.round(inches * TWIPS_PER_IN);
const PARAGRAPH_AFTER = 132; // ≈ 0.6em of 11pt, like the editor

const ALIGN: Record<Align, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

const HEADING = {
  h1: HeadingLevel.HEADING_1,
  h2: HeadingLevel.HEADING_2,
  h3: HeadingLevel.HEADING_3,
  h4: HeadingLevel.HEADING_4,
  h5: HeadingLevel.HEADING_5,
  h6: HeadingLevel.HEADING_6,
  title: HeadingLevel.TITLE,
} as const;

type Block = Paragraph | Table;

type Ctx = {
  input: ExportInput;
  maxImageWidth: number;
  /** Ordered-list numbering instances (each list restarts at its start number). */
  orderedRefs: Set<number>;
  nextInstance: { value: number };
};

export async function toDocx(input: ExportInput): Promise<Uint8Array> {
  const { settings } = input;
  const ctx: Ctx = {
    input,
    maxImageWidth: contentWidthPx(settings),
    orderedRefs: new Set(),
    nextInstance: { value: 1 },
  };

  const body = convertBlocks(input.doc.content ?? [], ctx, { listLevel: 0 });
  if (body.length === 0) body.push(new Paragraph({}));

  const { headers, footers, titlePage } = regions(ctx);
  const paper = paperSize(settings);
  const m = settings.margins;

  const doc = new Document({
    title: input.title,
    creator: "Ajaia Docs",
    ...(settings.pageColor.toLowerCase() !== "#ffffff" ? { background: { color: settings.pageColor.slice(1) } } : {}),
    styles: {
      default: {
        document: { run: { font: "Arial", size: 22 }, paragraph: { spacing: { after: PARAGRAPH_AFTER, line: 276 } } },
        title: { run: { font: "Arial", size: BLOCK_FONT_SIZE.title * 2, color: "000000" }, paragraph: { spacing: { after: 60 } } },
        heading1: headingStyle("h1"),
        heading2: headingStyle("h2"),
        heading3: headingStyle("h3"),
        heading4: headingStyle("h4"),
        heading5: headingStyle("h5"),
        heading6: { ...headingStyle("h6"), run: { ...headingStyle("h6").run, italics: true } },
        hyperlink: { run: { color: "1155CC", underline: {} } },
      },
      paragraphStyles: [
        {
          id: "Subtitle",
          name: "Subtitle",
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { font: "Arial", size: BLOCK_FONT_SIZE.subtitle * 2, color: BLOCK_COLOR.subtitle },
          paragraph: { spacing: { after: 240 } },
        },
      ],
    },
    numbering: { config: numberingConfig(ctx) },
    sections: [
      {
        properties: {
          titlePage,
          page: {
            size: {
              width: twips(paper.width),
              height: twips(paper.height),
              orientation: settings.orientation === "landscape" ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: twips(m.top),
              right: twips(m.right),
              bottom: twips(m.bottom),
              left: twips(m.left),
              header: twips(settings.header.distance),
              footer: twips(settings.footer.distance),
            },
            pageNumbers: { start: settings.pageNumbers.startAt },
          },
        },
        headers,
        footers,
        children: body,
      },
    ],
  });

  return new Uint8Array(await Packer.toArrayBuffer(doc));
}

function headingStyle(kind: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") {
  return {
    run: { font: "Arial", size: BLOCK_FONT_SIZE[kind] * 2, bold: false, color: BLOCK_COLOR[kind] ?? "000000" },
    paragraph: { spacing: { before: kind === "h1" ? 400 : 320, after: 120 } },
  };
}

/* ------------------------------------------------------------------ headers, footers, page numbers */

function regions(ctx: Ctx) {
  const { settings, header, footer } = ctx.input;
  const numberOn = (page: number) => pageNumberFor(settings, page) !== null;
  const [vertical, align] = settings.pageNumbers.position.split("-") as ["top" | "bottom", Align];
  // A separate first page is needed for a different first header/footer, or to hide its number.
  const titlePage = settings.differentFirstPage || (settings.pageNumbers.enabled && !settings.pageNumbers.showOnFirstPage);

  const build = (region: "header" | "footer", content: Node | null, withNumber: boolean) => {
    const children: Block[] = [];
    const number = withNumber && (vertical === "top") === (region === "header")
      ? new Paragraph({ alignment: ALIGN[align], children: [new TextRun({ children: [PageNumber.CURRENT] })] })
      : null;
    if (number && region === "header") children.push(number);
    if (content && !isEmptyRegion(content)) children.push(...convertBlocks(content.content ?? [], ctx, { listLevel: 0 }));
    if (number && region === "footer") children.push(number);
    if (children.length === 0) children.push(new Paragraph({}));
    return region === "header" ? new Header({ children }) : new Footer({ children });
  };

  const firstHeaderContent = settings.differentFirstPage ? header.first : header.default;
  const firstFooterContent = settings.differentFirstPage ? footer.first : footer.default;

  return {
    titlePage,
    headers: {
      default: build("header", header.default, numberOn(1)) as Header,
      ...(titlePage ? { first: build("header", firstHeaderContent, numberOn(0)) as Header } : {}),
    },
    footers: {
      default: build("footer", footer.default, numberOn(1)) as Footer,
      ...(titlePage ? { first: build("footer", firstFooterContent, numberOn(0)) as Footer } : {}),
    },
  };
}

/* ------------------------------------------------------------------ lists */

const BULLETS = ["●", "○", "■"];

function numberingConfig(ctx: Ctx) {
  const levels = (format: "bullet" | "decimal"): ILevelsOptions[] =>
    Array.from({ length: 9 }, (_, level) => ({
      level,
      format:
        format === "bullet"
          ? LevelFormat.BULLET
          : [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3],
      text: format === "bullet" ? BULLETS[level % 3] : `%${level + 1}.`,
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: twips(INDENT_IN * (level + 1)), hanging: twips(0.25) } } },
    }));
  // Ordered lists are collected while converting; references are created per start number.
  return [
    { reference: "bullets", levels: levels("bullet") },
    ...[...ctx.orderedRefs].map((start) => ({
      reference: `ordered-${start}`,
      levels: levels("decimal").map((l, i) => (i === 0 ? { ...l, start } : l)),
    })),
  ];
}

/* ------------------------------------------------------------------ blocks */

type BlockCtx = {
  listLevel: number;
  numbering?: IParagraphOptions["numbering"];
  /** Indent for continuation paragraphs inside list items / quotes, in inches. */
  extraIndent?: number;
  quote?: boolean;
};

function convertBlocks(nodes: Node[], ctx: Ctx, bctx: BlockCtx): Block[] {
  const out: Block[] = [];
  let breakBefore = false;
  for (const node of nodes) {
    if (node.type === "pageBreak") {
      breakBefore = true;
      continue;
    }
    const converted = convertBlock(node, ctx, bctx, breakBefore);
    if (breakBefore && converted.length && !(converted[0] instanceof Paragraph)) {
      out.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (converted.length) breakBefore = false;
    out.push(...converted);
  }
  if (breakBefore) out.push(new Paragraph({ children: [new PageBreak()] }));
  return out;
}

function convertBlock(node: Node, ctx: Ctx, bctx: BlockCtx, pageBreakBefore: boolean): Block[] {
  switch (node.type) {
    case "paragraph":
    case "heading":
      return [textParagraph(node, ctx, bctx, pageBreakBefore)];

    case "codeBlock": {
      const lines = plainText(node).split("\n");
      return [
        new Paragraph({
          pageBreakBefore,
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F1F1" },
          indent: { left: twips(bctx.extraIndent ?? 0) },
          children: lines.map((line, i) => new TextRun({ text: line, font: "Courier New", break: i ? 1 : undefined })),
        }),
      ];
    }

    case "blockquote":
      return convertBlocks(node.content ?? [], ctx, { ...bctx, extraIndent: (bctx.extraIndent ?? 0) + INDENT_IN, quote: true });

    case "bulletList":
    case "orderedList": {
      let numbering: IParagraphOptions["numbering"];
      if (node.type === "bulletList") {
        numbering = { reference: "bullets", level: Math.min(8, bctx.listLevel) };
      } else {
        const start = Math.max(0, Number(node.attrs?.start) || 1);
        ctx.orderedRefs.add(start);
        numbering = { reference: `ordered-${start}`, level: Math.min(8, bctx.listLevel), instance: ctx.nextInstance.value++ };
      }
      return (node.content ?? []).flatMap((item) => listItem(item, ctx, bctx, numbering));
    }

    case "taskList":
      return (node.content ?? []).flatMap((item) => {
        const [first, ...rest] = item.content ?? [];
        const indent = INDENT_IN * (bctx.listLevel + 1) + (bctx.extraIndent ?? 0);
        const box = new TextRun({ text: item.attrs?.checked ? "☒ " : "☐ " });
        const firstPara = first
          ? textParagraph(first, ctx, { ...bctx, extraIndent: indent }, false, [box], item.attrs?.checked === true)
          : new Paragraph({ children: [box] });
        return [firstPara, ...convertBlocks(rest, ctx, { ...bctx, listLevel: bctx.listLevel + 1, extraIndent: indent })];
      });

    case "table":
      return [table(node, ctx, bctx)];

    case "image": {
      const run = imageRun(node, ctx);
      return run ? [new Paragraph({ pageBreakBefore, children: [run] })] : [];
    }

    case "horizontalRule":
      return [
        new Paragraph({
          pageBreakBefore,
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "BDBDBD", space: 1 } },
          children: [],
        }),
      ];

    default:
      return node.content ? convertBlocks(node.content, ctx, bctx) : [];
  }
}

function listItem(item: Node, ctx: Ctx, bctx: BlockCtx, numbering: IParagraphOptions["numbering"]): Block[] {
  const out: Block[] = [];
  let numbered = false;
  for (const child of item.content ?? []) {
    if (child.type === "bulletList" || child.type === "orderedList" || child.type === "taskList") {
      out.push(...convertBlock(child, ctx, { ...bctx, listLevel: bctx.listLevel + 1 }, false));
    } else if (!numbered && (child.type === "paragraph" || child.type === "heading")) {
      out.push(textParagraph(child, ctx, { ...bctx, numbering }, false));
      numbered = true;
    } else {
      out.push(...convertBlock(child, ctx, { ...bctx, extraIndent: INDENT_IN * (bctx.listLevel + 1) }, false));
    }
  }
  return out;
}

function textParagraph(
  node: Node,
  ctx: Ctx,
  bctx: BlockCtx,
  pageBreakBefore: boolean,
  prefix: ParagraphChild[] = [],
  strike = false,
): Paragraph {
  const kind = blockKind(node);
  const indentIn = blockIndent(node) * INDENT_IN + (bctx.extraIndent ?? 0);
  const lineHeight = blockLineHeight(node);
  return new Paragraph({
    pageBreakBefore,
    ...(kind === "subtitle" ? { style: "Subtitle" } : kind !== "normal" ? { heading: HEADING[kind] } : {}),
    alignment: ALIGN[blockAlign(node)],
    spacing: { line: Math.round(240 * lineHeight) },
    ...(bctx.numbering ? { numbering: bctx.numbering } : indentIn ? { indent: { left: twips(indentIn) } } : {}),
    ...(bctx.quote ? { border: { left: { style: BorderStyle.SINGLE, size: 12, color: "DDDDDD", space: 8 } } } : {}),
    children: [...prefix, ...inlineRuns(node.content ?? [], ctx, strike)],
  });
}

function inlineRuns(nodes: Node[], ctx: Ctx, forceStrike = false): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  let link: { href: string; runs: TextRun[] } | null = null;
  const flush = () => {
    if (link) out.push(new ExternalHyperlink({ link: link.href, children: link.runs }));
    link = null;
  };

  for (const node of nodes) {
    if (node.type === "hardBreak") {
      const br = new TextRun({ text: "", break: 1 });
      if (link) link.runs.push(br);
      else out.push(br);
      continue;
    }
    if (node.type === "image") {
      flush();
      const run = imageRun(node, ctx);
      if (run) out.push(run);
      continue;
    }
    if (node.type !== "text" || !node.text) continue;
    const s = textStyle(node);
    const run = new TextRun({
      text: node.text,
      bold: s.bold || undefined,
      italics: s.italic || undefined,
      underline: s.underline || s.href ? {} : undefined,
      strike: s.strike || forceStrike || undefined,
      superScript: s.superscript || undefined,
      subScript: s.subscript || undefined,
      color: s.color ?? (s.href ? "1155CC" : undefined),
      size: s.fontSize ? Math.round(s.fontSize * 2) : undefined,
      font: s.code ? "Courier New" : (s.fontFamily ?? undefined),
      shading: s.highlight ? { type: ShadingType.CLEAR, color: "auto", fill: s.highlight } : undefined,
    });
    if (s.href) {
      if (link && link.href !== s.href) flush();
      if (!link) link = { href: s.href, runs: [] };
      link.runs.push(run);
    } else {
      flush();
      out.push(run);
    }
  }
  flush();
  return out;
}

function imageRun(node: Node, ctx: Ctx) {
  const src = String(node.attrs?.src ?? "");
  const image = ctx.input.images.get(src);
  if (!image) return null;
  const size = imageDisplaySize(node, image, ctx.maxImageWidth);
  return new ImageRun({
    type: image.mime === "image/png" ? "png" : "jpg",
    data: image.data,
    transformation: size,
    altText: { name: String(node.attrs?.alt ?? "Image"), description: String(node.attrs?.alt ?? ""), title: String(node.attrs?.title ?? "") },
  });
}

function table(node: Node, ctx: Ctx, bctx: BlockCtx): Table {
  const rows = node.content ?? [];
  const columnCount = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + (Number(c.attrs?.colspan) || 1), 0)));
  const widthTwips = Math.round(((contentWidthPx(ctx.input.settings) - (bctx.extraIndent ?? 0) * 96) / 96) * TWIPS_PER_IN);
  return new Table({
    width: { size: widthTwips, type: WidthType.DXA },
    columnWidths: Array.from({ length: columnCount }, () => Math.floor(widthTwips / columnCount)),
    rows: rows.map(
      (row) =>
        new TableRow({
          tableHeader: (row.content ?? []).every((c) => c.type === "tableHeader") || undefined,
          children: (row.content ?? []).map((cell) => {
            const children = convertBlocks(cell.content ?? [], ctx, { listLevel: 0 });
            const header = cell.type === "tableHeader";
            return new TableCell({
              columnSpan: Number(cell.attrs?.colspan) > 1 ? Number(cell.attrs?.colspan) : undefined,
              rowSpan: Number(cell.attrs?.rowspan) > 1 ? Number(cell.attrs?.rowspan) : undefined,
              shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: "F3F3F3" } : undefined,
              margins: { top: 60, bottom: 60, left: 120, right: 120 },
              children: children.length ? children : [new Paragraph({})],
            });
          }),
        }),
    ),
  });
}
