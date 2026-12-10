import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_BYTES,
  convertFileToHtml,
  markdownToHtml,
  textToHtml,
  titleFromFilename,
  validateImportFile,
} from "@/lib/import";
import { HttpError } from "@/lib/http";

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

function statusOf(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    return e instanceof HttpError ? e.status : "not-http-error";
  }
  return "no-error";
}

describe("validateImportFile", () => {
  it("accepts supported extensions case-insensitively", () => {
    expect(validateImportFile("notes.TXT", 10)).toBe("text");
    expect(validateImportFile("readme.md", 10)).toBe("markdown");
    expect(validateImportFile("report.docx", 10)).toBe("docx");
  });

  it("rejects unsupported types, empty and oversized files", () => {
    expect(statusOf(() => validateImportFile("photo.png", 10))).toBe(415);
    expect(statusOf(() => validateImportFile("noextension", 10))).toBe(415);
    expect(statusOf(() => validateImportFile("empty.txt", 0))).toBe(400);
    expect(statusOf(() => validateImportFile("big.txt", MAX_IMPORT_BYTES + 1))).toBe(413);
  });
});

describe("titleFromFilename", () => {
  it("strips the extension and keeps inner dots", () => {
    expect(titleFromFilename("Q3 plan.final.md")).toBe("Q3 plan.final");
    expect(titleFromFilename(".md")).toBe("Imported document");
  });
});

describe("converters", () => {
  it("turns plain text into escaped paragraphs", () => {
    expect(textToHtml("Hello <b>\nworld\n\nSecond")).toBe(
      "<p>Hello &lt;b&gt;<br>world</p><p>Second</p>",
    );
  });

  it("keeps Markdown formatting", () => {
    const html = markdownToHtml("# Title\n\n**bold** _it_\n\n- a\n- b\n\n1. one");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>it</em>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<ol>");
  });

  it("escapes raw HTML embedded in Markdown", () => {
    const html = markdownToHtml('<script>alert("x")</script>\n\ntext');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("rejects files with no readable text", async () => {
    await expect(convertFileToHtml("text", bytes("  \n\n  "))).rejects.toMatchObject({ status: 400 });
  });

  it("rejects invalid UTF-8", async () => {
    const invalid = new Uint8Array([0xff, 0xfe, 0xfd]).buffer;
    await expect(convertFileToHtml("text", invalid)).rejects.toMatchObject({ status: 400 });
  });
});
