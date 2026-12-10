"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { getBlockStyle } from "./extensions/block-format";
import { wordCount } from "./formatting";
import { pageSize, type PageSetup } from "./view-prefs";

const PX_PER_IN = 96;

/** Horizontal ruler in inches with shaded margins (reflects Page setup). */
export function Ruler({ page }: { page: Pick<PageSetup, "orientation" | "margins"> }) {
  const { width } = pageSize(page);
  const ticks = Array.from({ length: Math.round(width * 8) + 1 }, (_, i) => i);

  return (
    <div
      aria-hidden="true"
      className="relative mx-auto h-5 select-none border-b border-neutral-300 bg-white text-[9px] text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900"
      style={{ width: width * PX_PER_IN }}
    >
      <div className="absolute inset-y-0 left-0 bg-neutral-200/80 dark:bg-neutral-800" style={{ width: page.margins.left * PX_PER_IN }} />
      <div className="absolute inset-y-0 right-0 bg-neutral-200/80 dark:bg-neutral-800" style={{ width: page.margins.right * PX_PER_IN }} />
      {ticks.map((i) => {
        const inch = i % 8 === 0;
        const half = i % 4 === 0;
        return (
          <span key={i} className="absolute bottom-0" style={{ left: (i / 8) * PX_PER_IN }}>
            <span className={`block w-px bg-neutral-400 dark:bg-neutral-600 ${inch ? "h-2.5" : half ? "h-1.5" : "h-1"}`} />
            {inch && i > 0 && i < width * 8 ? <span className="absolute -top-3 -translate-x-1/2">{i / 8}</span> : null}
          </span>
        );
      })}
    </div>
  );
}

/** Headings (and Title/Subtitle) as a clickable outline. */
export function Outline({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const items = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const list: { pos: number; text: string; depth: number }[] = [];
      e.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;
        const style = getBlockStyle(node);
        if (style !== "normal" && node.textContent.trim()) {
          const depth = style === "title" ? 0 : style === "subtitle" ? 1 : Number(style.slice(1)) - 1;
          list.push({ pos, text: node.textContent.trim(), depth });
        }
        return false;
      });
      return list;
    },
  });

  return (
    <nav aria-label="Document outline" className="no-print w-56 shrink-0 pr-2">
      <div className="sticky top-40 rounded-xl p-2">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">Outline</h2>
          <button type="button" onClick={onClose} aria-label="Hide outline" className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-neutral-800">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {items.length === 0 ? (
          <p className="text-xs text-neutral-500">Headings you add to the document will appear here.</p>
        ) : (
          <ul className="space-y-0.5 text-sm">
            {items.map((item) => (
              <li key={item.pos}>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().setTextSelection(item.pos + 1).scrollIntoView().run()}
                  style={{ paddingLeft: `${0.5 + Math.min(item.depth, 5) * 0.75}rem` }}
                  className="block w-full cursor-pointer truncate rounded py-1 pr-2 text-left text-neutral-700 hover:bg-brand-50 hover:text-brand-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {item.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}

export function WordCountBadge({ editor, onClick }: { editor: Editor; onClick: () => void }) {
  const words = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection, doc } = e.state;
      const text = selection.empty ? doc.textBetween(0, doc.content.size, " ", " ") : doc.textBetween(selection.from, selection.to, " ", " ");
      return { n: wordCount(text).words, selection: !selection.empty };
    },
  });
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-print fixed bottom-4 left-4 z-30 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-700 shadow-md hover:bg-brand-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
    >
      {words.n} {words.n === 1 ? "word" : "words"}
      {words.selection ? " selected" : ""}
    </button>
  );
}
