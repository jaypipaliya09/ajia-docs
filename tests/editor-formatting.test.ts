// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/react";
import { createExtensions } from "@/components/editor/extensions";
import { getSearchState } from "@/components/editor/extensions/search";
import { currentFontSize, normalizeUrl, parseFontSize, stepFontSize } from "@/components/editor/formatting";

let editor: Editor | undefined;
const make = (content: string) => (editor = new Editor({ extensions: createExtensions(), content }));
afterEach(() => editor?.destroy());

describe("saved HTML round-trips through the editor schema", () => {
  it("keeps text styles, colors, alignment, spacing and indent", () => {
    const html =
      '<p data-doc-style="title" style="text-align: center; line-height: 2" data-indent="2">' +
      '<span style="font-family: Georgia, serif; font-size: 18pt; color: #ff0000">Styled</span> ' +
      '<mark data-color="#ffff00" style="background-color: #ffff00; color: inherit">hi</mark> ' +
      "<s>strike</s> <sup>2</sup> <sub>x</sub></p>";
    const out = make(html).getHTML();
    expect(out).toContain('data-doc-style="title"');
    expect(out).toContain("text-align: center");
    expect(out).toContain("line-height: 2");
    expect(out).toContain('data-indent="2"');
    expect(out).toContain("font-family: Georgia, serif");
    expect(out).toContain("font-size: 18pt");
    expect(out).toMatch(/color: (#ff0000|rgb\(255, 0, 0\))/);
    expect(out).toContain('data-color="#ffff00"');
    expect(out).toMatch(/<s>strike<\/s>/);
    expect(out).toContain("<sup>2</sup>");
    expect(out).toContain("<sub>x</sub>");
  });

  it("keeps headings 4-6, tables, images, task lists, links and page breaks", () => {
    const html =
      "<h5>Small heading</h5>" +
      '<table><tbody><tr><th colspan="1" rowspan="1"><p>A</p></th></tr><tr><td colspan="1" rowspan="1"><p>1</p></td></tr></tbody></table>' +
      '<img src="https://example.com/a.png" alt="pic">' +
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>done</p></div></li></ul>' +
      '<p><a href="https://example.com">link</a></p><div data-page-break=""></div><p>after</p>';
    const out = make(html).getHTML();
    expect(out).toContain("<h5>Small heading</h5>");
    expect(out).toContain("<table");
    expect(out).toContain("<th");
    expect(out).toContain('src="https://example.com/a.png"');
    expect(out).toContain('data-type="taskList"');
    expect(out).toContain('data-checked="true"');
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain("data-page-break");
  });

  it("drops javascript: links", () => {
    const out = make('<p><a href="javascript:alert(1)">x</a></p>').getHTML();
    expect(out).not.toContain("javascript:");
  });
});

describe("block format commands", () => {
  it("switches paragraph styles and keeps alignment", () => {
    const e = make('<p style="text-align: right">Hello</p>');
    e.commands.setTextSelection(2);
    e.commands.setBlockStyle("h2");
    expect(e.getHTML()).toMatch(/^<h2 style="text-align: right;?">Hello<\/h2>/);
    e.commands.setBlockStyle("subtitle");
    expect(e.getHTML()).toMatch(/<p style="text-align: right;?" data-doc-style="subtitle">Hello/);
    e.commands.setBlockStyle("normal");
    expect(e.getHTML()).toMatch(/^<p style="text-align: right;?">Hello<\/p>/);
  });

  it("indents paragraphs, and nests list items instead", () => {
    const e = make("<p>Para</p><ul><li><p>one</p></li><li><p>two</p></li></ul>");
    e.commands.setTextSelection(2);
    e.commands.indent();
    e.commands.indent();
    expect(e.getHTML()).toContain('data-indent="2"');
    e.commands.outdent();
    expect(e.getHTML()).toContain('data-indent="1"');

    let target = 0;
    e.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === "two") target = pos;
    });
    e.commands.setTextSelection(target);
    e.commands.indent();
    expect(e.getHTML()).toMatch(/<li><p>one<\/p><ul><li><p>two<\/p><\/li><\/ul><\/li>/);
  });

  it("sets line spacing", () => {
    const e = make("<p>Para</p>");
    e.commands.setTextSelection(2);
    e.commands.setLineHeight("1.5");
    expect(e.getHTML()).toContain("line-height: 1.5");
    e.commands.setLineHeight(null);
    expect(e.getHTML()).not.toContain("line-height");
  });
});

describe("find and replace", () => {
  it("finds case-insensitively and replaces one or all", () => {
    const e = make("<p>Cat cat</p><p>concat</p>");
    e.commands.setSearch("cat");
    expect(getSearchState(e.state)?.matches).toHaveLength(3);
    e.commands.setSearch("cat", true);
    expect(getSearchState(e.state)?.matches).toHaveLength(2);

    e.commands.setTextSelection(1); // search starts from the cursor
    e.commands.setSearch("cat");
    e.commands.replaceMatch("dog");
    expect(e.getText()).toBe("dog cat\n\nconcat");
    e.commands.replaceAllMatches("dog");
    expect(e.getText()).toBe("dog dog\n\ncondog");
    expect(getSearchState(e.state)?.matches).toHaveLength(0);
  });
});

describe("formatting helpers", () => {
  it("parses and steps font sizes", () => {
    expect(parseFontSize("14pt")).toBe(14);
    expect(parseFontSize("16px")).toBe(12);
    expect(stepFontSize(11, 1)).toBe(12);
    expect(stepFontSize(13, -1)).toBe(12);
    expect(stepFontSize(96, 1)).toBe(108);
  });

  it("reports the default size of the block at the cursor", () => {
    const e = make("<h1>Big</h1>");
    e.commands.setTextSelection(2);
    expect(currentFontSize(e)).toBe(20);
  });

  it("normalizes link URLs and rejects unsafe ones", () => {
    expect(normalizeUrl("example.com")).toBe("https://example.com/");
    expect(normalizeUrl("mailto:a@b.co")).toBe("mailto:a@b.co");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("  ")).toBeNull();
  });
});
