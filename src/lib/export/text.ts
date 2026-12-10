import { plainText, type ExportInput, type Node } from "./model";

/** Plain text: structure kept with bullets, numbers, tabs between table cells and form feeds for page breaks. */
export async function toText(input: ExportInput): Promise<string> {
  return blocks(input.doc.content ?? [], 0).replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function blocks(nodes: Node[], depth: number): string {
  return nodes.map((n) => block(n, depth)).filter((s) => s !== "").join("\n\n");
}

function block(node: Node, depth: number): string {
  const pad = "    ".repeat(depth);
  switch (node.type) {
    case "paragraph":
    case "heading":
    case "codeBlock":
      return pad + plainText(node).replace(/\n/g, `\n${pad}`);
    case "bulletList":
    case "orderedList":
    case "taskList": {
      const start = Number(node.attrs?.start) || 1;
      return (node.content ?? [])
        .map((item, i) => {
          const marker =
            node.type === "orderedList" ? `${start + i}.` : node.type === "taskList" ? (item.attrs?.checked ? "[x]" : "[ ]") : "•";
          const [first, ...rest] = item.content ?? [];
          const head = first ? plainText(first) : "";
          const tail = rest.length ? "\n" + blocks(rest, depth + 1) : "";
          return `${pad}${marker} ${head}${tail}`;
        })
        .join("\n");
    }
    case "blockquote":
      return blocks(node.content ?? [], depth)
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
    case "table":
      return (node.content ?? [])
        .map((row) => pad + (row.content ?? []).map((cell) => plainText(cell).replace(/\s+/g, " ").trim()).join("\t"))
        .join("\n");
    case "image":
      return `${pad}[Image${node.attrs?.alt ? `: ${node.attrs.alt}` : ""}]`;
    case "horizontalRule":
      return pad + "-".repeat(40);
    case "pageBreak":
      return "\f";
    default:
      return node.content ? blocks(node.content, depth) : "";
  }
}
