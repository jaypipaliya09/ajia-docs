"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { createExtensions } from "./extensions";

/**
 * Editor for one header or footer. It is a separate, small document (like in Google Docs and
 * Word), mounted only while that region is being edited; the body still has a single editor.
 * It uses the same schema, so the main formatting toolbar can drive it while it has focus.
 */
export function RegionEditor({
  label,
  initialHtml,
  onChange,
  onReady,
  onExit,
}: {
  label: string;
  initialHtml: string;
  onChange: (html: string) => void;
  onReady: (editor: Editor | null) => void;
  onExit: () => void;
}) {
  const [extensions] = useState(() => createExtensions(undefined, { editable: true }));
  // Latest callbacks, read from editor event handlers that were created once.
  const exitRef = useRef(onExit);
  const changeRef = useRef(onChange);
  useEffect(() => {
    exitRef.current = onExit;
    changeRef.current = onChange;
  }, [onExit, onChange]);
  const editor = useEditor({
    extensions,
    content: initialHtml || "<p></p>",
    immediatelyRender: false,
    autofocus: "end",
    editorProps: {
      attributes: { class: "tiptap-content region-content", "aria-label": label, role: "textbox", "aria-multiline": "true" },
      handleKeyDown: (_view, event) => {
        if (event.key === "Escape") {
          exitRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => changeRef.current(e.isEmpty ? "" : e.getHTML()),
  });

  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);

  return editor ? <EditorContent editor={editor} /> : null;
}
