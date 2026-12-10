import { blockKind, plainText, textStyle, type ExportInput, type Node } from "./model";

/**
 * GitHub-flavoured Markdown. Markdown has no colours, fonts or underline, so those are dropped;
 * structure (headings, emphasis, links, lists, checklists, tables, images) is kept.
 */
export async function toMarkdown(input: ExportInput): Promise<string> {
  return blocks(input.doc.content ?? [], "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function blocks(nodes: Node[], indent: string): string {
  return nodes
    .map((n) => block(n, indent))
    .filter((s) => s !== "")
    .join("\n\n");
}

const MD_SPECIAL = /([\\`*_{}[\]<>#+\-!|~])/g;
const escapeMd = (text: string) => text.replace(MD_SPECIAL, "\\$1");

function inline(nodes: Node[] = []): string {
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "  \n";
      if (node.type === "image") return image(node);
      if (node.type !== "text") return inline(node.content);
      const s = textStyle(node);
      const raw = node.text ?? "";
      if (s.code) return wrapLink("`" + raw.replace(/`/g, "ˋ") + "`", s.href);
      // Keep surrounding spaces outside the markers so the Markdown stays valid.
      const [, lead, core, trail] = raw.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ["", "", raw, ""];
      if (!core) return raw;
      let text = escapeMd(core);
      if (s.strike) text = `~~${text}~~`;
      if (s.italic) text = `*${text}*`;
      if (s.bold) text = `**${text}**`;
      if (s.superscript) text = `<sup>${text}</sup>`;
      if (s.subscript) text = `<sub>${text}</sub>`;
      return lead + wrapLink(text, s.href) + trail;
    })
    .join("");
}

function wrapLink(text: string, href: string | null) {
  return href ? `[${text}](${href.replace(/[()\s]/g, encodeURIComponent)})` : text;
}

function image(node: Node) {
  const src = String(node.attrs?.src ?? "");
  if (!src) return "";
  return `![${escapeMd(String(node.attrs?.alt ?? ""))}](${src.replace(/[()\s]/g, encodeURIComponent)})`;
}

function block(node: Node, indent: string): string {
  switch (node.type) {
    case "paragraph":
    case "heading": {
      const text = inline(node.content);
      const kind = blockKind(node);
      if (kind === "title") return `${indent}# ${text}`;
      if (kind === "subtitle") return `${indent}*${text.trim()}*`;
      if (kind.startsWith("h")) return `${indent}${"#".repeat(Number(kind.slice(1)))} ${text}`;
      return text ? indent + text.replace(/\n/g, `\n${indent}`) : "";
    }
    case "codeBlock":
      return `${indent}\`\`\`${node.attrs?.language ?? ""}\n${plainText(node)}\n${indent}\`\`\``;
    case "blockquote":
      return blocks(node.content ?? [], "")
        .split("\n")
        .map((l) => `${indent}> ${l}`)
        .join("\n");
    case "bulletList":
    case "orderedList":
    case "taskList": {
      const start = Number(node.attrs?.start) || 1;
      return (node.content ?? [])
        .map((item, i) => {
          const marker =
            node.type === "orderedList" ? `${start + i}.` : node.type === "taskList" ? `- [${item.attrs?.checked ? "x" : " "}]` : "-";
          const childIndent = indent + " ".repeat(marker.length + 1);
          const [first, ...rest] = item.content ?? [];
          const head = first ? block(first, "").trim() : "";
          const tail = rest.length ? "\n\n" + blocks(rest, childIndent) : "";
          return `${indent}${marker} ${head}${tail}`;
        })
        .join("\n");
    }
    case "table": {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) => (cell.content ?? []).map((p) => inline(p.content)).join(" ").replace(/\|/g, "\\|").trim()),
      );
      if (!rows.length) return "";
      const width = Math.max(...rows.map((r) => r.length));
      const line = (cells: string[]) => `${indent}| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
      return [line(rows[0]), `${indent}|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
    }
    case "image":
      return indent + image(node);
    case "horizontalRule":
      return `${indent}---`;
    case "pageBreak":
      // No page concept in Markdown; an HTML break survives most renderers that print.
      return '<div style="page-break-after: always"></div>';
    default:
      return node.content ? blocks(node.content, indent) : "";
  }
}
