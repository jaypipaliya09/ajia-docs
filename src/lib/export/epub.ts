import JSZip from "jszip";
import { DOCUMENT_CSS } from "./html";
import { escapeXml, type ExportInput, type ImageData } from "./model";

/**
 * EPUB 3 publication. Reflowable e-book: keeps text formatting, colours, lists, tables, links and
 * images; page breaks become e-reader page breaks. Headers/footers and page numbers don't apply
 * to reflowable e-books, so they are omitted (e-readers paginate and number pages themselves).
 */
export async function toEpub(input: ExportInput): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  );

  // Images: embed loaded ones as files, drop the rest (remote/unloadable images aren't allowed in EPUB).
  const manifestImages: string[] = [];
  let counter = 0;
  const imageNames = new Map<string, string>();
  const body = toXhtml(input.html.body).replace(/<img\b([^>]*?)\ssrc="([^"]*)"([^>]*)\/?>/g, (_m, before: string, src: string, after: string) => {
    const decoded = src.replace(/&amp;/g, "&");
    const image: ImageData | undefined = input.images.get(decoded);
    if (!image) return "";
    let name = imageNames.get(decoded);
    if (!name) {
      name = `images/image${++counter}.${image.mime === "image/png" ? "png" : "jpg"}`;
      imageNames.set(decoded, name);
      zip.file(`OEBPS/${name}`, image.data);
      manifestImages.push(`<item id="img${counter}" href="${name}" media-type="${image.mime}"/>`);
    }
    const alt = /\salt="/.test(before + after) ? "" : ' alt=""';
    return `<img${before} src="${name}"${after.replace(/\/$/, "")}${alt}/>`;
  });

  const title = escapeXml(input.title);
  const id = `urn:uuid:${uuid()}`;
  zip.file(
    "OEBPS/content.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><meta charset="utf-8"/><title>${title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`,
  );
  zip.file("OEBPS/style.css", `${DOCUMENT_CSS}\nbody{margin:0 5%}\n`);
  zip.file(
    "OEBPS/nav.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><meta charset="utf-8"/><title>${title}</title></head><body><nav epub:type="toc" id="toc"><ol><li><a href="content.xhtml">${title}</a></li></ol></nav></body></html>`,
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en">` +
      `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${id}</dc:identifier><dc:title>${title}</dc:title><dc:language>en</dc:language>` +
      `<meta property="dcterms:modified">${input.date.replace(/\.\d+Z$/, "Z")}</meta></metadata>` +
      `<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>` +
      `<item id="content" href="content.xhtml" media-type="application/xhtml+xml"/><item id="css" href="style.css" media-type="text/css"/>${manifestImages.join("")}</manifest>` +
      `<spine><itemref idref="content"/></spine></package>`,
  );
  return zip.generateAsync({ type: "uint8array", mimeType: "application/epub+zip" });
}

const VOID = /<(br|hr|img|col|input)\b([^>]*?)\s*\/?>/g;

/** Converts schema-generated HTML to well-formed XHTML (void tags closed, named entities replaced). */
export function toXhtml(html: string) {
  return html
    .replace(VOID, (_m, tag: string, attrs: string) => `<${tag}${attrs.replace(/\s(checked|disabled)(?=\s|$)/g, ' $1="$1"')}/>`)
    .replace(/&nbsp;/g, "&#160;")
    .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;");
}

function uuid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "00000000-0000-4000-8000-000000000000";
}
