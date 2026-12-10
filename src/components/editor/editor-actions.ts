"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { getBlockStyle } from "./extensions/block-format";
import { clampFontSize, currentFontLabel, currentFontSize, stepFontSize } from "./formatting";

export type TextAlignValue = "left" | "center" | "right" | "justify";

/**
 * Formatting state at the cursor, shared by the toolbar and menu bar.
 * useEditorState re-renders only when this selected snapshot changes.
 */
export function useFormattingState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const block = e.state.selection.$from.parent;
      const align = (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left";
      return {
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        superscript: e.isActive("superscript"),
        subscript: e.isActive("subscript"),
        bulletList: e.isActive("bulletList"),
        orderedList: e.isActive("orderedList"),
        taskList: e.isActive("taskList"),
        link: e.isActive("link"),
        linkHref: (e.getAttributes("link").href as string | undefined) ?? "",
        inTable: e.isActive("table"),
        blockStyle: getBlockStyle(block),
        fontLabel: currentFontLabel(e),
        fontSize: currentFontSize(e),
        color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
        highlight: (e.getAttributes("highlight").color as string | undefined) ?? null,
        align: align as TextAlignValue,
        lineHeight: (block.attrs.lineHeight as string | null) ?? null,
        selectionEmpty: e.state.selection.empty,
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        canIndent: e.can().indent(),
        canOutdent: e.can().outdent(),
      };
    },
  });
}

export type FormattingState = ReturnType<typeof useFormattingState>;

export function setFontSize(editor: Editor, size: number) {
  editor.chain().focus().setFontSize(`${clampFontSize(size)}pt`).run();
}

export function stepSize(editor: Editor, direction: 1 | -1) {
  setFontSize(editor, stepFontSize(currentFontSize(editor), direction));
}

export function applyLink(editor: Editor, href: string, text: string) {
  const chain = editor.chain().focus();
  if (editor.isActive("link")) {
    chain.extendMarkRange("link").setLink({ href }).run();
  } else if (editor.state.selection.empty) {
    chain.insertContent({ type: "text", text: text || href, marks: [{ type: "link", attrs: { href } }] }).run();
  } else {
    chain.setLink({ href }).run();
  }
}

export function removeLink(editor: Editor) {
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
}

export function insertImage(editor: Editor, src: string, alt: string) {
  editor.chain().focus().setImage({ src, alt }).run();
}

export function insertTable(editor: Editor, rows: number, cols: number) {
  editor.chain().focus().insertTable({ rows, cols, withHeaderRow: false }).run();
}

export function setAlign(editor: Editor, align: TextAlignValue) {
  editor.chain().focus().setTextAlign(align).run();
}

export function clearFormatting(editor: Editor) {
  editor.chain().focus().unsetAllMarks().setLineHeight(null).run();
}

export function insertDateTime(editor: Editor, kind: "date" | "time" | "datetime") {
  const now = new Date();
  const text =
    kind === "date"
      ? now.toLocaleDateString(undefined, { dateStyle: "long" })
      : kind === "time"
        ? now.toLocaleTimeString(undefined, { timeStyle: "short" })
        : now.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
  editor.chain().focus().insertContent(text).run();
}
