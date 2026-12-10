// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { Editor } from "@tiptap/react";
import { DOMParser } from "@xmldom/xmldom";
import { createExtensions } from "@/components/editor/extensions";
import { convertFileToHtml } from "@/lib/import";
import { createStyleResolver, readRPr } from "@/lib/docx-colors";

const W_URI = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W = `xmlns:w="${W_URI}"`;

/** Builds a minimal but valid .docx; `styles` is the inner XML of <w:styles>. */
async function makeDocx(body: string, styles?: string) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  );
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`);
  if (styles !== undefined) zip.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8"?><w:styles ${W}>${styles}</w:styles>`);
  const buf = await zip.generateAsync({ type: "uint8array" });
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

const run = (text: string, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (runs: string, pStyle?: string) =>
  `<w:p>${pStyle ? `<w:pPr><w:pStyle w:val="${pStyle}"/></w:pPr>` : ""}${runs}</w:p>`;
const style = (type: string, id: string, name: string, inner: string, extra = "") =>
  `<w:style w:type="${type}" w:styleId="${id}"${extra}><w:name w:val="${name}"/>${inner}</w:style>`;

/** The pattern used by real Word files: colours live on styles, not on the text. */
const WORD_STYLES =
  style("paragraph", "Normal", "Normal", "", ' w:default="1"') +
  style("paragraph", "Title", "Title", '<w:basedOn w:val="Normal"/><w:rPr><w:color w:val="17365D"/></w:rPr>') +
  style("paragraph", "Subtitle", "Subtitle", '<w:basedOn w:val="Normal"/><w:rPr><w:color w:val="4F81BD" w:themeColor="accent1"/></w:rPr>') +
  style("paragraph", "Heading1", "heading 1", '<w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="365F91"/></w:rPr>') +
  style("paragraph", "Heading2", "heading 2", '<w:basedOn w:val="Heading1"/>') +
  style("character", "Emph", "Emphasis Red", '<w:rPr><w:color w:val="C00000"/></w:rPr>');

const rPr = (xml: string) => new DOMParser().parseFromString(`<w:rPr ${W}>${xml}</w:rPr>`, "text/xml").documentElement;

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

describe("reading Word colours", () => {
  it("reads colour, highlight and shading; auto/none mean 'explicitly no colour'", () => {
    expect(readRPr(rPr('<w:color w:val="FF0000"/>'))).toEqual({ color: "ff0000" });
    expect(readRPr(rPr('<w:highlight w:val="yellow"/>'))).toEqual({ background: "ffff00" });
    expect(readRPr(rPr('<w:shd w:val="clear" w:color="auto" w:fill="C6EFCE"/>'))).toEqual({ background: "c6efce" });
    expect(readRPr(rPr('<w:color w:val="auto"/><w:highlight w:val="none"/>'))).toEqual({ color: null, background: null });
    expect(readRPr(rPr("<w:b/>"))).toEqual({});
  });

  it("follows basedOn chains, ignores loops", () => {
    const styles =
      `<w:styles ${W}>` +
      style("paragraph", "A", "A", '<w:rPr><w:color w:val="111111"/></w:rPr>') +
      style("paragraph", "B", "B", '<w:basedOn w:val="A"/>') +
      style("paragraph", "Loop1", "Loop1", '<w:basedOn w:val="Loop2"/>') +
      style("paragraph", "Loop2", "Loop2", '<w:basedOn w:val="Loop1"/>') +
      "</w:styles>";
    const resolver = createStyleResolver(styles);
    expect(resolver.paragraph("B").color).toBe("111111");
    expect(resolver.paragraph("Loop1")).toEqual({ color: undefined, background: undefined });
  });
});

describe(".docx import keeps colours", () => {
  it("keeps colours that come from Word styles (Title, Subtitle, headings, character styles)", async () => {
    const docx = await makeDocx(
      para(run("Project plan"), "Title") +
        para(run("Draft"), "Subtitle") +
        para(run("Goals"), "Heading1") +
        para(run("Details"), "Heading2") +
        para(run("Normal ") + `<w:r><w:rPr><w:rStyle w:val="Emph"/></w:rPr><w:t>styled</w:t></w:r>` + run(" and ") + run("override", '<w:color w:val="00B050"/>'), "Heading1"),
      WORD_STYLES,
    );
    const html = await convertFileToHtml("docx", docx);

    expect(html).toContain('<p data-doc-style="title"><span style="color: #17365d">Project plan</span></p>');
    expect(html).toContain('<p data-doc-style="subtitle"><span style="color: #4f81bd">Draft</span></p>');
    expect(html).toContain('<h1><span style="color: #365f91">Goals</span></h1>');
    expect(html).toContain('<h2><span style="color: #365f91">Details</span></h2>'); // inherited via basedOn
    expect(html).toContain('<span style="color: #c00000">styled</span>'); // character style
    expect(html).toContain('<span style="color: #00b050">override</span>'); // direct beats style
    expect(html).not.toMatch(/[-]/);
  });

  it("keeps direct colours, highlight and shading", async () => {
    const docx = await makeDocx(
      para(
        run("Red ", '<w:color w:val="FF0000"/>') +
          run("bold blue ", '<w:b/><w:color w:val="1F4E79"/>') +
          run("plain ") +
          run("marked", '<w:highlight w:val="yellow"/>'),
      ) + para(run("both", '<w:color w:val="C00000"/><w:shd w:val="clear" w:fill="FFF2CC"/>')),
    );
    const html = await convertFileToHtml("docx", docx);

    expect(html).toContain('<span style="color: #ff0000">Red </span>');
    expect(html).toMatch(/<strong><span style="color: #1f4e79">bold blue <\/span><\/strong>/);
    expect(html).toContain('<mark data-color="#ffff00" style="background-color: #ffff00; color: inherit">marked</mark>');
    expect(html).toContain(
      '<span style="color: #c00000"><mark data-color="#fff2cc" style="background-color: #fff2cc; color: inherit">both</mark></span>',
    );

    // The editor keeps them, so they survive saving and reloading.
    const out = (editor = new Editor({ extensions: createExtensions(), content: html })).getHTML();
    expect(out).toMatch(/color: (#ff0000|rgb\(255, 0, 0\))/);
    expect(out).toMatch(/color: (#1f4e79|rgb\(31, 78, 121\))/);
    expect(out).toContain('data-color="#ffff00"');
    expect(out).toContain('data-color="#fff2cc"');
  });

  it("an explicit 'auto' colour on the text overrides the style; black stays default", async () => {
    const html = await convertFileToHtml(
      "docx",
      await makeDocx(para(run("auto", '<w:color w:val="auto"/>') + run(" black", '<w:color w:val="000000"/>'), "Heading1"), WORD_STYLES),
    );
    expect(html).toBe("<h1>auto black</h1>");
  });

  it("imports documents without colour exactly as before", async () => {
    const html = await convertFileToHtml("docx", await makeDocx(para(run("Hello ", "<w:b/>") + run("world"))));
    expect(html).toBe("<p><strong>Hello </strong>world</p>");
  });
});
