import { Extension, type AnyExtension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle, Color, FontFamily, FontSize } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Image from "@tiptap/extension-image";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { BlockFormat } from "./block-format";
import { PageBreak } from "./page-break";
import { Pagination } from "./pagination";
import { Search } from "./search";
import { clampFontSize, currentFontSize, stepFontSize } from "../formatting";

export type EditorShortcutHandlers = {
  onLink?: () => void;
  onFind?: () => void;
  onWordCount?: () => void;
  onShortcuts?: () => void;
};

type HandlerName = keyof EditorShortcutHandlers;

/** App-level shortcuts that need UI (popovers/dialogs), plus font size and clear formatting. */
function appShortcuts(handlers: { current: EditorShortcutHandlers }) {
  return Extension.create({
    name: "appShortcuts",
    addKeyboardShortcuts() {
      const call = (name: HandlerName) => {
        const handler = handlers.current[name];
        handler?.();
        return Boolean(handler);
      };
      return {
        "Mod-k": () => call("onLink"),
        "Mod-f": () => call("onFind"),
        "Mod-h": () => call("onFind"),
        "Mod-Shift-c": () => call("onWordCount"),
        "Mod-/": () => call("onShortcuts"),
        "Mod-\\": () => this.editor.chain().unsetAllMarks().run(),
        "Mod-Shift-.": () =>
          this.editor.commands.setFontSize(`${clampFontSize(stepFontSize(currentFontSize(this.editor), 1))}pt`),
        "Mod-Shift-,": () =>
          this.editor.commands.setFontSize(`${clampFontSize(stepFontSize(currentFontSize(this.editor), -1))}pt`),
      };
    },
  });
}

/**
 * The editor's full extension set. Used by the live editor and by tests, so the
 * schema that saves content is the same one that is tested.
 */
export function createExtensions(
  handlers: { current: EditorShortcutHandlers } = { current: {} },
  { editable = true, paginate = false }: { editable?: boolean; paginate?: boolean } = {},
): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: {
        openOnClick: !editable,
        autolink: true,
        defaultProtocol: "https",
        protocols: ["http", "https", "mailto"],
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Subscript,
    Superscript,
    Image.configure({
      allowBase64: true,
      resize: { enabled: editable, alwaysPreserveAspectRatio: true, minWidth: 40, minHeight: 40 },
    }),
    Table.configure({ resizable: editable }),
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({ nested: true }),
    BlockFormat,
    PageBreak,
    Search,
    appShortcuts(handlers),
    ...(paginate ? [Pagination] : []),
  ];
}
