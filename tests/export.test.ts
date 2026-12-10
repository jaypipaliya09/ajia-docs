/**
 * Each export format is generated from the same rich document and checked for a well-formed,
 * non-empty file that still contains the content, formatting and page features.
 */
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { EXPORT_FORMATS, assertValidOutput, loadConverter } from "@/lib/export/formats";
import type { ExportInput, ImageData, Node } from "@/lib/export/model";
import { pageSettingsSchema } from "@/lib/page-settings";

// 1×1 red PNG.
const PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64"),
);
const IMG_SRC = "https://example.test/pixel.png";

const text = (t: string, marks?: Node["marks"]): Node => ({ type: "text", text: t, ...(marks ? { marks } : {}) });
const p = (...content: Node[]): Node => ({ type: "paragraph", content });

const doc: Node = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [text("Quarterly report")] },
    p(
      text("Red bold ", [{ type: "bold" }, { type: "textStyle", attrs: { color: "#ff0000" } }]),
      text("and a "),
      text("link", [{ type: "link", attrs: { href: "https://example.com/a?b=1&c=2" } }]),
      text(" & <escapes> {braces} \\ café ✓"),
    ),
    { type: "bulletList", content: [{ type: "listItem", content: [p(text("First bullet"))] }] },
    { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [p(text("Third item"))] }] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p(text("Done task"))] }] },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [p(text("Name"))] }, { type: "tableHeader", content: [p(text("Score"))] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [p(text("Ada"))] }, { type: "tableCell", content: [p(text("42"))] }] },
      ],
    },
    { type: "image", attrs: { src: IMG_SRC, alt: "Pixel" } },
    { type: "pageBreak" },
    p(text("Second page text")),
  ],
};

const settings = pageSettingsSchema.parse({
  orientation: "landscape",
  header: { html: "<p>Acme header</p>", firstHtml: "<p>Cover header</p>" },
  footer: { html: "<p>Confidential</p>" },
  differentFirstPage: true,
  pageNumbers: { enabled: true, position: "bottom-center", startAt: 3, showOnFirstPage: false },
});

const images = new Map<string, ImageData>([[IMG_SRC, { data: PNG, mime: "image/png", width: 1, height: 1 }]]);

const input: ExportInput = {
  title: "Quarterly report",
  doc,
  header: { default: { type: "doc", content: [p(text("Acme header"))] }, first: { type: "doc", content: [p(text("Cover header"))] } },
  footer: { default: { type: "doc", content: [p(text("Confidential"))] }, first: null },
  html: {
    body: '<h1 style="text-align: center">Quarterly report</h1><p><strong><span style="color: #ff0000">Red bold</span></strong> &amp; café</p><p><img src="https://example.test/pixel.png" alt="Pixel"><br></p><div data-type="page-break" class="page-break"></div><p>Second page text</p>',
    header: "<p>Acme header</p>",
    headerFirst: "<p>Cover header</p>",
    footer: "<p>Confidential</p>",
    footerFirst: "",
  },
  settings,
  images,
  date: "2026-12-10T10:00:00.000Z",
};

async function run(id: (typeof EXPORT_FORMATS)[number]["id"]) {
  const output = await (await loadConverter(id))(input);
  assertValidOutput(id, output);
  return output;
}

function parseXml(xml: string) {
  const errors: string[] = [];
  const push = (msg: string) => {
    errors.push(msg);
  };
  const dom = new DOMParser({ errorHandler: { error: push, fatalError: push } }).parseFromString(xml, "application/xml");
  expect(errors).toEqual([]);
  return dom;
}

describe("export formats", () => {
  it("only lists formats with a converter", async () => {
    for (const f of EXPORT_FORMATS) expect(typeof (await loadConverter(f.id))).toBe("function");
  });

  it("refuses empty or broken output", () => {
    expect(() => assertValidOutput("txt", "")).toThrow();
    expect(() => assertValidOutput("pdf", "not a pdf")).toThrow();
    expect(() => assertValidOutput("docx", "plain text")).toThrow();
    expect(() => assertValidOutput("rtf", "{\\rtf1 unbalanced")).toThrow();
  });

  it("docx: valid package with styles, header/footer, first page, PAGE field, page break, image", async () => {
    const zip = await JSZip.loadAsync(await run("docx"));
    const documentXml = await zip.file("word/document.xml")!.async("string");
    parseXml(documentXml);
    expect(documentXml).toContain("Quarterly report");
    expect(documentXml).toMatch(/w:color w:val="FF0000"/i);
    expect(documentXml).toMatch(/<w:br w:type="page"\/>|w:pageBreakBefore/);
    expect(documentXml).toContain("w:orient=\"landscape\"");
    expect(documentXml).toContain("<w:titlePg");
    expect(documentXml).toMatch(/w:pgNumType w:start="3"/);
    expect(documentXml).toContain("<w:tbl>");
    expect(documentXml).toContain("<w:drawing>");
    const parts = Object.keys(zip.files);
    const headers = await Promise.all(parts.filter((n) => /word\/header\d+\.xml/.test(n)).map((n) => zip.file(n)!.async("string")));
    const footers = await Promise.all(parts.filter((n) => /word\/footer\d+\.xml/.test(n)).map((n) => zip.file(n)!.async("string")));
    expect(headers.join()).toContain("Acme header");
    expect(headers.join()).toContain("Cover header");
    expect(footers.join()).toContain("Confidential");
    expect(footers.join()).toMatch(/PAGE/);
    expect(parts.some((n) => n.startsWith("word/media/"))).toBe(true);
    const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
    expect(rels).toContain("https://example.com/a?b=1&amp;c=2");
  });

  it("odt: valid package with page layout, header/footer, page-number field, page break", async () => {
    const zip = await JSZip.loadAsync(await run("odt"));
    expect(Object.keys(zip.files)[0]).toBe("mimetype");
    const content = await zip.file("content.xml")!.async("string");
    const styles = await zip.file("styles.xml")!.async("string");
    parseXml(content);
    parseXml(styles);
    parseXml(await zip.file("META-INF/manifest.xml")!.async("string"));
    expect(content).toContain("Quarterly report");
    expect(content).toContain('fo:color="#ff0000"');
    expect(content).toContain('fo:break-before="page"');
    expect(content).toContain("<table:table ");
    expect(content).toContain("<draw:image");
    expect(styles).toContain('style:print-orientation="landscape"');
    expect(styles).toContain("Acme header");
    expect(styles).toContain("Cover header");
    expect(styles).toContain("<text:page-number");
    expect(styles).toContain("<style:footer-first");
  });

  it("pdf: real PDF with multiple pages", async () => {
    const pdf = (await run("pdf")) as Uint8Array;
    const raw = Buffer.from(pdf).toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    const pages = raw.match(/\/Type\s*\/Page\b/g) ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(raw).toContain("/Title");
  }, 30_000);

  it("pdf: header/footer per page and computed page numbers", async () => {
    const { buildPdfDefinition } = await import("@/lib/export/pdf");
    const def = buildPdfDefinition(input);
    const header = def.header as (page: number, count: number, size: unknown) => unknown;
    const footer = def.footer as (page: number, count: number, size: unknown) => unknown;
    const str = (v: unknown) => JSON.stringify(v);
    expect(str(header(1, 2, null))).toContain("Cover header");
    expect(str(header(2, 2, null))).toContain("Acme header");
    // First page number hidden; page 2 shows startAt + 1 = 4.
    expect(str(footer(1, 2, null))).not.toMatch(/"text":"3"/);
    expect(str(footer(2, 2, null))).toContain('"text":"4"');
    expect(str(footer(2, 2, null))).toContain("Confidential");
    expect(def.pageOrientation).toBe("landscape");
  });

  it("rtf: balanced groups, colours, page break, header/footer and PAGE field", async () => {
    const rtf = (await run("rtf")) as string;
    expect(rtf.startsWith("{\\rtf1")).toBe(true);
    expect(rtf).toContain("\\red255\\green0\\blue0");
    expect(rtf).toContain("\\page");
    expect(rtf).toContain("{\\header ");
    expect(rtf).toContain("{\\headerf ");
    expect(rtf).toContain("{\\footer ");
    expect(rtf).toContain("\\fldinst{PAGE}");
    expect(rtf).toContain("\\pgnstarts3");
    expect(rtf).toContain("\\titlepg");
    expect(rtf).toContain("\\landscape");
    expect(rtf).toContain("\\trowd");
    expect(rtf).toContain("\\pngblip");
    expect(rtf).toContain("caf\\u233?");
    expect(rtf).toContain("\\{braces\\}");
  });

  it("txt / md / html keep the content and structure", async () => {
    const txt = (await run("txt")) as string;
    expect(txt).toContain("Quarterly report");
    expect(txt).toContain("• First bullet");
    expect(txt).toContain("3. Third item");
    expect(txt).toContain("Name\tScore");
    expect(txt).toContain("\f");

    const md = (await run("md")) as string;
    expect(md).toContain("# Quarterly report");
    expect(md).toContain("**Red bold**");
    expect(md).toContain("[link](https://example.com/a?b=1&c=2)");
    expect(md).toContain("- [x] Done task");
    expect(md).toContain("| Name | Score |");
    expect(md).toContain("3. Third item");

    const html = (await run("html")) as string;
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain("<title>Quarterly report</title>");
    expect(html).toContain("color: #ff0000");
    expect(html).toContain("Cover header");
    expect(html).toContain("@page{size:letter landscape");
  });

  it("epub: valid EPUB 3 container with well-formed XHTML and embedded image", async () => {
    const zip = await JSZip.loadAsync(await run("epub"));
    expect(Object.keys(zip.files)[0]).toBe("mimetype");
    expect(await zip.file("mimetype")!.async("string")).toBe("application/epub+zip");
    const xhtml = await zip.file("OEBPS/content.xhtml")!.async("string");
    parseXml(xhtml);
    parseXml(await zip.file("OEBPS/content.opf")!.async("string"));
    expect(xhtml).toContain("Quarterly report");
    expect(xhtml).toContain('src="images/image1.png"');
    expect(zip.file("OEBPS/images/image1.png")).not.toBeNull();
  });
});
