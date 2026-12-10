import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

/**
 * Keeps Word text colours, highlights and shading on .docx import.
 *
 * mammoth (our .docx converter) ignores colour completely. Most Word files don't colour text
 * directly either: Title, Headings, links etc. get their colour from styles in styles.xml.
 * So before mammoth runs we:
 *   1. work out each run's effective colour the way Word does
 *      (document defaults < paragraph style < character style < direct formatting,
 *       each style following its `basedOn` chain),
 *   2. wrap the run's text in invisible marker characters that carry an index into a colour table,
 *   3. let mammoth convert as usual (the markers pass through as plain text),
 *   4. replace the markers with the inline styles TipTap parses:
 *      `<span style="color">` (TextStyle/Color) and `<mark data-color>` (Highlight).
 * Only validated 6-digit hex values reach the output, so nothing from the file becomes markup.
 */

const W_NS = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main", // "Strict" Open XML
]);

// Private-use characters; a document would essentially never contain this exact sequence.
const OPEN = "";
const CLOSE = "";
const SEP = "";
const MARKER_CHARS = /[-]/g;

/** Word's named highlight colours (w:highlight w:val). */
export const WORD_HIGHLIGHTS: Record<string, string> = {
  yellow: "ffff00",
  green: "00ff00",
  cyan: "00ffff",
  magenta: "ff00ff",
  blue: "0000ff",
  red: "ff0000",
  darkBlue: "000080",
  darkCyan: "008080",
  darkGreen: "008000",
  darkMagenta: "800080",
  darkRed: "800000",
  darkYellow: "808000",
  darkGray: "808080",
  lightGray: "c0c0c0",
  black: "000000",
  white: "ffffff",
};

/** `undefined` = not set at this level (inherit); `null` = explicitly none/auto. */
export type RunColors = { color?: string | null; background?: string | null };

type El = Element;

const isW = (node: Node | null): node is El =>
  !!node && node.nodeType === 1 && W_NS.has((node as El).namespaceURI ?? "");

function children(el: El | null | undefined, name: string): El[] {
  if (!el) return [];
  const out: El[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) if (isW(n) && n.localName === name) out.push(n);
  return out;
}
const child = (el: El | null | undefined, name: string) => children(el, name)[0];

/** Reads a w: attribute regardless of the prefix used. */
function wAttr(el: El | undefined, name: string) {
  if (!el) return undefined;
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    if (a.localName === name && W_NS.has(a.namespaceURI ?? "")) return a.value;
  }
  return undefined;
}

function hex(value: string | undefined) {
  const v = value?.toLowerCase();
  return v && /^[0-9a-f]{6}$/.test(v) ? v : null;
}

/** Colour settings in one <w:rPr> (direct formatting or a style's run properties). */
export function readRPr(rPr: El | undefined): RunColors {
  const out: RunColors = {};
  if (!rPr) return out;
  const color = child(rPr, "color");
  if (color) out.color = hex(wAttr(color, "val")); // "auto" -> null (explicit default)

  const highlight = wAttr(child(rPr, "highlight"), "val");
  if (highlight !== undefined) out.background = WORD_HIGHLIGHTS[highlight] ?? null; // "none" -> null
  if (out.background == null) {
    const shd = child(rPr, "shd");
    if (shd) {
      const fill = hex(wAttr(shd, "fill"));
      if (fill || out.background === undefined) out.background = fill;
    }
  }
  return out;
}

const merge = (base: RunColors, over: RunColors): RunColors => ({
  color: over.color !== undefined ? over.color : base.color,
  background: over.background !== undefined ? over.background : base.background,
});

type StyleDef = { type: string; basedOn?: string; rPr?: El; isDefault: boolean };

/** Style lookup with `basedOn` inheritance, from styles.xml. */
export function createStyleResolver(stylesXml: string | null) {
  const styles = new Map<string, StyleDef>();
  let defaults: RunColors = {};
  const defaultByType = new Map<string, string>();

  if (stylesXml) {
    const root = new DOMParser().parseFromString(stylesXml, "text/xml").documentElement;
    const docDefaults = child(root, "docDefaults");
    defaults = readRPr(child(child(docDefaults, "rPrDefault"), "rPr"));
    for (const s of children(root, "style")) {
      const id = wAttr(s, "styleId");
      const type = wAttr(s, "type") ?? "paragraph";
      if (!id) continue;
      const isDefault = ["1", "true", "on"].includes(wAttr(s, "default") ?? "");
      styles.set(id, { type, basedOn: wAttr(child(s, "basedOn"), "val"), rPr: child(s, "rPr"), isDefault });
      if (isDefault) defaultByType.set(type, id);
    }
  }

  const cache = new Map<string, RunColors>();
  function resolve(id: string | undefined, seen = new Set<string>()): RunColors {
    if (!id || seen.has(id)) return {};
    const cached = cache.get(id);
    if (cached) return cached;
    const def = styles.get(id);
    if (!def) return {};
    seen.add(id);
    const result = merge(resolve(def.basedOn, seen), readRPr(def.rPr));
    cache.set(id, result);
    return result;
  }

  return {
    defaults,
    paragraph: (id: string | undefined) => resolve(id ?? defaultByType.get("paragraph")),
    character: (id: string | undefined) => resolve(id ?? defaultByType.get("character")),
  };
}

/** Final colours for output: drop "none", and treat black text as the default colour. */
function finalize({ color, background }: RunColors) {
  return {
    color: color && color !== "000000" ? color : null,
    background: background && background !== "ffffff" ? background : null,
  };
}

/**
 * Adds colour markers to the text of every coloured run in document.xml.
 * Returns the rewritten XML and the colour table the markers index into.
 */
export function markColoredRuns(documentXml: string, stylesXml: string | null) {
  const doc = new DOMParser().parseFromString(documentXml, "text/xml");
  const resolver = createStyleResolver(stylesXml);
  const table: { color: string | null; background: string | null }[] = [];
  const indexOf = new Map<string, number>();

  const runs = doc.getElementsByTagNameNS("*", "r");
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (!isW(run)) continue;
    // Only real text nodes; skip empty ones so we never create text where Word had none.
    const texts = children(run, "t").filter((t) => (t.textContent ?? "").length > 0);
    if (texts.length === 0) continue;

    let para: Node | null = run.parentNode;
    while (para && !(isW(para) && para.localName === "p")) para = para.parentNode;
    const pStyle = wAttr(child(child(para as El | null, "pPr"), "pStyle"), "val");
    const rPr = child(run, "rPr");
    const rStyle = wAttr(child(rPr, "rStyle"), "val");

    let effective = resolver.defaults;
    effective = merge(effective, resolver.paragraph(pStyle));
    effective = merge(effective, resolver.character(rStyle));
    effective = merge(effective, readRPr(rPr));
    const { color, background } = finalize(effective);
    if (!color && !background) continue;

    const key = `${color}|${background}`;
    let index = indexOf.get(key);
    if (index === undefined) {
      index = table.length;
      table.push({ color, background });
      indexOf.set(key, index);
    }
    const first = texts[0];
    const last = texts[texts.length - 1];
    first.insertBefore(doc.createTextNode(`${OPEN}${index}${SEP}`), first.firstChild);
    last.appendChild(doc.createTextNode(`${CLOSE}${index}${SEP}`));
  }

  return { xml: table.length ? new XMLSerializer().serializeToString(doc) : documentXml, table };
}

/** Replaces colour markers in mammoth's HTML with inline styles TipTap understands. */
export function applyColorMarkers(html: string, table: { color: string | null; background: string | null }[]) {
  const open = new RegExp(`${OPEN}(\\d+)${SEP}`, "g");
  const close = new RegExp(`${CLOSE}(\\d+)${SEP}`, "g");
  return html
    .replace(open, (_, i: string) => {
      const entry = table[Number(i)];
      if (!entry) return "";
      return (
        (entry.color ? `<span style="color: #${entry.color}">` : "") +
        (entry.background
          ? `<mark data-color="#${entry.background}" style="background-color: #${entry.background}; color: inherit">`
          : "")
      );
    })
    .replace(close, (_, i: string) => {
      const entry = table[Number(i)];
      if (!entry) return "";
      return (entry.background ? "</mark>" : "") + (entry.color ? "</span>" : "");
    })
    .replace(MARKER_CHARS, "");
}

/** Word's Title / Subtitle map onto the editor's own paragraph styles. */
export const TITLE_STYLE_MAP = [
  "p[style-name='Title'] => p.ajaia-doc-title:fresh",
  "p[style-name='Subtitle'] => p.ajaia-doc-subtitle:fresh",
];

export function applyTitleClasses(html: string) {
  return html
    .replace(/<p class="ajaia-doc-title">/g, '<p data-doc-style="title">')
    .replace(/<p class="ajaia-doc-subtitle">/g, '<p data-doc-style="subtitle">');
}

/** Rewrites the .docx so its colours survive mammoth. */
export async function prepareDocxColors(buffer: Buffer) {
  const none = { buffer, table: [] as ReturnType<typeof markColoredRuns>["table"] };
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return none; // let mammoth report the broken file
  }
  const documentFile = zip.file("word/document.xml");
  if (!documentFile) return none;
  const stylesXml = (await zip.file("word/styles.xml")?.async("string")) ?? null;

  let marked: ReturnType<typeof markColoredRuns>;
  try {
    marked = markColoredRuns(await documentFile.async("string"), stylesXml);
  } catch {
    return none; // colour is a nice-to-have; never block the import on it
  }
  if (marked.table.length === 0) return none;
  zip.file("word/document.xml", marked.xml);
  return { buffer: await zip.generateAsync({ type: "nodebuffer" }), table: marked.table };
}
