import { Extension } from "@tiptap/react";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Node as PMNode, NodeType } from "@tiptap/pm/model";

/** Block-level styles offered by the paragraph style dropdown. */
export type BlockStyle = "normal" | "title" | "subtitle" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

export const BLOCK_STYLES: { value: BlockStyle; label: string }[] = [
  { value: "normal", label: "Normal text" },
  { value: "title", label: "Title" },
  { value: "subtitle", label: "Subtitle" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "h4", label: "Heading 4" },
  { value: "h5", label: "Heading 5" },
  { value: "h6", label: "Heading 6" },
];

/** Default font size (pt) of each block style; mirrors the CSS in globals.css. */
export const DEFAULT_FONT_SIZE: Record<BlockStyle, number> = {
  normal: 11,
  title: 26,
  subtitle: 15,
  h1: 20,
  h2: 16,
  h3: 14,
  h4: 12,
  h5: 11,
  h6: 11,
};

export const MAX_INDENT = 8;
const INDENT_PT = 36; // 0.5 inch per level, like Google Docs
const BLOCK_TYPES = ["paragraph", "heading"];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockFormat: {
      setBlockStyle: (style: BlockStyle) => ReturnType;
      setLineHeight: (lineHeight: string | null) => ReturnType;
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
  }
}

/** Calls `fn` for every paragraph/heading touched by the selection. */
function forEachBlock(state: EditorState, fn: (node: PMNode, pos: number) => void) {
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (BLOCK_TYPES.includes(node.type.name)) {
      fn(node, pos);
      return false;
    }
    return true;
  });
}

export function getBlockStyle(node: PMNode | null | undefined): BlockStyle {
  if (!node) return "normal";
  if (node.type.name === "heading") return `h${node.attrs.level}` as BlockStyle;
  if (node.attrs.docStyle === "title" || node.attrs.docStyle === "subtitle") return node.attrs.docStyle;
  return "normal";
}

function canSetType(state: EditorState, pos: number, type: NodeType) {
  const $pos = state.doc.resolve(pos);
  const index = $pos.index();
  return $pos.parent.canReplaceWith(index, index + 1, type);
}

function changeIndent(tr: Transaction, state: EditorState, delta: number) {
  let changed = false;
  forEachBlock(state, (node, pos) => {
    const next = Math.max(0, Math.min(MAX_INDENT, (node.attrs.indent ?? 0) + delta));
    if (next !== node.attrs.indent) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      changed = true;
    }
  });
  return changed;
}

const LIST_ITEM_TYPES = ["listItem", "taskItem"];

/**
 * Paragraph-level formatting that StarterKit lacks: Title/Subtitle styles,
 * line spacing and indentation. Stored as attributes on paragraph/heading nodes,
 * so it round-trips through the saved HTML.
 */
export const BlockFormat = Extension.create({
  name: "blockFormat",

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          docStyle: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-doc-style"),
            renderHTML: (attrs) => (attrs.docStyle ? { "data-doc-style": attrs.docStyle } : {}),
          },
          lineHeight: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {}),
          },
          indent: {
            default: 0,
            parseHTML: (el) => {
              const value = Number.parseInt(el.getAttribute("data-indent") ?? "0", 10);
              return Number.isFinite(value) ? Math.max(0, Math.min(MAX_INDENT, value)) : 0;
            },
            renderHTML: (attrs) =>
              attrs.indent
                ? { "data-indent": attrs.indent, style: `margin-left: ${attrs.indent * INDENT_PT}pt` }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setBlockStyle:
        (style) =>
        ({ state, tr, dispatch }) => {
          const { paragraph, heading } = state.schema.nodes;
          let changed = false;
          forEachBlock(state, (node, pos) => {
            const isHeading = style.startsWith("h");
            const type = isHeading ? heading : paragraph;
            if (type !== node.type && !canSetType(state, pos, type)) return;
            const attrs = {
              lineHeight: node.attrs.lineHeight,
              indent: node.attrs.indent,
              textAlign: node.attrs.textAlign,
              docStyle: style === "title" || style === "subtitle" ? style : null,
              ...(isHeading ? { level: Number(style.slice(1)) } : {}),
            };
            tr.setNodeMarkup(pos, type, attrs);
            changed = true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      setLineHeight:
        (lineHeight) =>
        ({ state, tr, dispatch }) => {
          let changed = false;
          forEachBlock(state, (node, pos) => {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight });
            changed = true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      indent:
        () =>
        ({ editor, commands, state, tr, dispatch }) => {
          // Use the command-scoped `commands` so list changes share this transaction.
          for (const item of LIST_ITEM_TYPES) {
            if (editor.isActive(item)) return commands.sinkListItem(item);
          }
          const changed = changeIndent(tr, state, 1);
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      outdent:
        () =>
        ({ editor, commands, state, tr, dispatch }) => {
          for (const item of LIST_ITEM_TYPES) {
            if (editor.isActive(item)) return commands.liftListItem(item);
          }
          const changed = changeIndent(tr, state, -1);
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Lists and tables handle Tab themselves; elsewhere Tab indents like Google Docs.
      Tab: ({ editor }) => (editor.isActive("table") ? false : editor.commands.indent()),
      "Shift-Tab": ({ editor }) => (editor.isActive("table") ? false : editor.commands.outdent()),
    };
  },
});
