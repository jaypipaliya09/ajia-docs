import { generateHTML, generateJSON, type JSONContent } from "@tiptap/core";
import { createExtensions } from "./extensions";

/**
 * Header/footer HTML is user content. Before it is rendered outside an editor we parse it
 * through the editor schema and serialise it again, so only known nodes, marks and attributes
 * survive (no scripts, event handlers or unknown tags). Browser-only (needs DOMParser).
 */
const schemaExtensions = createExtensions(undefined, { editable: false });
const cache = new Map<string, string>();

export function htmlToJson(html: string): JSONContent {
  return generateJSON(html || "<p></p>", schemaExtensions);
}

export function sanitizeHtml(html: string): string {
  if (!html) return "";
  const cached = cache.get(html);
  if (cached !== undefined) return cached;
  const safe = generateHTML(htmlToJson(html), schemaExtensions);
  if (cache.size > 50) cache.clear();
  cache.set(html, safe);
  return safe;
}
