"use client";

import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { getSearchState } from "./extensions/search";
import { wordCount } from "./formatting";
import { insertImage } from "./editor-actions";
import { ImageForm } from "./pickers";
import { Modal, closeDialog, formatShortcut } from "./ui";
import { PAGE_NUMBER_POSITIONS, type PageNumberPosition, type PageSettings } from "@/lib/page-settings";
import { DEFAULT_PAGE, type PageSetup, type ViewPrefs } from "./view-prefs";

export type DialogName =
  | "find"
  | "wordCount"
  | "specialChars"
  | "shortcuts"
  | "details"
  | "pageSetup"
  | "preferences"
  | "help"
  | "about"
  | "image"
  | "pageNumbers";

/* ------------------------------------------------------------------ Find and replace */

/** Non-modal panel so the document stays scrollable while searching. */
export function FindReplacePanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [term, setTerm] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    const selected = empty ? "" : editor.state.doc.textBetween(from, to, " ");
    return selected.length <= 100 && !selected.includes("\n") ? selected : "";
  });
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);

  const { count, index } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const st = getSearchState(e.state);
      return { count: st?.matches.length ?? 0, index: st?.index ?? -1 };
    },
  });

  useEffect(() => {
    findRef.current?.select();
  }, []);

  useEffect(() => {
    editor.commands.setSearch(term, caseSensitive);
  }, [editor, term, caseSensitive]);

  useEffect(() => () => void editor.commands.clearSearch(), [editor]);

  function close() {
    onClose();
    editor.commands.focus();
  }

  const go = (direction: 1 | -1) => editor.commands.goToMatch(direction);

  return (
    <section
      role="dialog"
      aria-label="Find and replace"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      className="no-print fixed top-32 right-4 z-40 w-[22rem] rounded-xl border border-neutral-200 bg-white p-4 text-sm shadow-xl shadow-black/10 dark:border-neutral-700 dark:bg-[#1c1c20]"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Find and replace</h2>
        <button type="button" onClick={close} aria-label="Close find and replace" className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      <label className="mt-3 block text-xs font-medium text-neutral-600 dark:text-neutral-300">
        Find
        <div className="mt-1 flex items-center gap-1">
          <input
            ref={findRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                go(e.shiftKey ? -1 : 1);
              }
            }}
            className="field-input"
          />
          <button type="button" onClick={() => go(-1)} disabled={!count} aria-label="Previous match" className="rounded p-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800">
            <ChevronUp className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => go(1)} disabled={!count} aria-label="Next match" className="rounded p-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800">
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </label>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400" aria-live="polite">
        {term ? (count ? `${index + 1} of ${count}` : "No results") : " "}
      </p>
      <label className="mt-2 block text-xs font-medium text-neutral-600 dark:text-neutral-300">
        Replace with
        <input value={replacement} onChange={(e) => setReplacement(e.target.value)} className="field-input mt-1" />
      </label>
      <label className="mt-3 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="accent-brand-600" />
        Match case
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" disabled={!count} onClick={() => editor.commands.replaceMatch(replacement)} className="btn btn-secondary h-8 px-3 text-xs">
          Replace
        </button>
        <button type="button" disabled={!count} onClick={() => editor.commands.replaceAllMatches(replacement)} className="btn btn-primary h-8 px-3 text-xs">
          Replace all
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Word count */

export function WordCountDialog({
  editor,
  showWhileTyping,
  onToggleShowWhileTyping,
  onClose,
}: {
  editor: Editor;
  showWhileTyping: boolean;
  onToggleShowWhileTyping: (value: boolean) => void;
  onClose: () => void;
}) {
  const { doc, selection } = editor.state;
  const all = wordCount(doc.textBetween(0, doc.content.size, " ", " "));
  const selected = selection.empty ? null : wordCount(doc.textBetween(selection.from, selection.to, " ", " "));
  const rows: [string, number][] = [
    ["Pages (approx.)", Math.max(1, Math.ceil(all.words / 500))],
    ["Words", all.words],
    ["Characters", all.characters],
    ["Characters excluding spaces", all.charactersNoSpaces],
  ];

  return (
    <Modal title="Word count" size="sm" onClose={onClose} footer={<button type="button" onClick={closeDialog} className="btn btn-primary">OK</button>}>
      <table className="w-full">
        <thead>
          <tr className="text-xs text-neutral-500">
            <th className="pb-2 text-left font-medium" />
            {selected ? <th className="pb-2 text-right font-medium">Selection</th> : null}
            <th className="pb-2 text-right font-medium">Document</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value], i) => (
            <tr key={label} className="border-t border-neutral-100 dark:border-neutral-800">
              <td className="py-1.5">{label}</td>
              {selected ? (
                <td className="py-1.5 text-right tabular-nums">
                  {i === 0 ? "—" : [null, selected.words, selected.characters, selected.charactersNoSpaces][i]}
                </td>
              ) : null}
              <td className="py-1.5 text-right tabular-nums">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="mt-4 flex items-center gap-2">
        <input type="checkbox" checked={showWhileTyping} onChange={(e) => onToggleShowWhileTyping(e.target.checked)} className="accent-brand-600" />
        Display word count while typing
      </label>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Special characters */

const SPECIAL_CHARS: { group: string; chars: string }[] = [
  { group: "Punctuation", chars: "—–…•·§¶†‡‰′″‹›«»¿¡“”‘’" },
  { group: "Currency", chars: "$€£¥₹₩₽¢₿" },
  { group: "Math", chars: "±×÷≠≈≤≥∞√∑∏∫∂∆πµ°%‰¼½¾²³¹" },
  { group: "Arrows", chars: "←↑→↓↔↕⇐⇒⇔↩↪" },
  { group: "Symbols", chars: "©®™✓✗★☆♥♦♣♠☐☑☒♪☀☁☂✉☎" },
  { group: "Greek", chars: "αβγδεζηθλμξσφψωΓΔΘΛΣΦΨΩ" },
];

export function SpecialCharactersDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [last, setLast] = useState<string | null>(null);
  return (
    <Modal title="Special characters" size="lg" onClose={onClose} footer={<button type="button" onClick={closeDialog} className="btn btn-secondary">Done</button>}>
      <div className="space-y-4">
        {SPECIAL_CHARS.map(({ group, chars }) => (
          <section key={group}>
            <h3 className="mb-1.5 text-xs font-medium text-neutral-500">{group}</h3>
            <div className="flex flex-wrap gap-1">
              {Array.from(chars).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  aria-label={`Insert ${ch}`}
                  onClick={() => {
                    editor.chain().insertContent(ch).run();
                    setLast(ch);
                  }}
                  className="h-9 w-9 cursor-pointer rounded-md border border-neutral-200 text-lg hover:border-brand-300 hover:bg-brand-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  {ch}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-4 text-xs text-neutral-500" aria-live="polite">
        {last ? `Inserted “${last}” at the cursor.` : "Click a character to insert it at the cursor."}
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Shortcuts */

export const SHORTCUTS: [string, string][] = [
  ["Bold", "Mod+B"],
  ["Italic", "Mod+I"],
  ["Underline", "Mod+U"],
  ["Strikethrough", "Mod+Shift+S"],
  ["Superscript / Subscript", "Mod+. / Mod+,"],
  ["Insert or edit link", "Mod+K"],
  ["Undo", "Mod+Z"],
  ["Redo", "Mod+Shift+Z"],
  ["Select all", "Mod+A"],
  ["Numbered list", "Mod+Shift+7"],
  ["Bulleted list", "Mod+Shift+8"],
  ["Checklist", "Mod+Shift+9"],
  ["Normal text / Heading 1–6", "Mod+Alt+0 … 6"],
  ["Align left / center / right / justify", "Mod+Shift+L / E / R / J"],
  ["Increase / decrease font size", "Mod+Shift+. / Mod+Shift+,"],
  ["Indent / outdent", "Tab / Shift+Tab"],
  ["Clear formatting", "Mod+\\"],
  ["Page break", "Mod+Enter"],
  ["Find and replace (in document)", "Mod+F / Mod+H"],
  ["Print", "Mod+P"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" size="lg" onClose={onClose}>
      <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between gap-4 border-b border-neutral-100 py-2 dark:border-neutral-800">
            <dt>{label}</dt>
            <dd>
              <kbd className="rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-xs dark:border-neutral-700 dark:bg-neutral-900">
                {formatShortcut(keys)}
              </kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Document details */

export type DocDetails = {
  title: string;
  owner: string;
  createdAt: string;
  lastSavedAt: string;
  access: string;
};

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function DocumentDetailsDialog({ details, editor, onClose }: { details: DocDetails; editor: Editor; onClose: () => void }) {
  const { words } = wordCount(editor.getText({ blockSeparator: " " }));
  const rows: [string, string][] = [
    ["Title", details.title],
    ["Owner", details.owner],
    ["Your access", details.access],
    ["Created", fmt(details.createdAt)],
    ["Last saved", fmt(details.lastSavedAt)],
    ["Words", String(words)],
  ];
  return (
    <Modal title="Document details" size="sm" onClose={onClose} footer={<button type="button" onClick={closeDialog} className="btn btn-primary">OK</button>}>
      <dl className="space-y-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-neutral-500 dark:text-neutral-400">{k}</dt>
            <dd className="truncate text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Page setup */

export function PageSetupDialog({ page, onSave, onClose }: { page: PageSetup; onSave: (page: PageSetup) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(page);
  const margin = (side: keyof PageSetup["margins"]) => (
    <label key={side} className="block text-xs font-medium capitalize text-neutral-600 dark:text-neutral-300">
      {side}
      <input
        type="number"
        min={0}
        max={3}
        step={0.1}
        value={draft.margins[side]}
        onChange={(e) => {
          const v = Math.min(3, Math.max(0, Number(e.target.value) || 0));
          setDraft({ ...draft, margins: { ...draft.margins, [side]: v } });
        }}
        className="field-input mt-1"
      />
    </label>
  );

  return (
    <Modal
      title="Page setup"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={() => setDraft(DEFAULT_PAGE)} className="btn btn-secondary mr-auto">
            Reset
          </button>
          <button type="button" onClick={closeDialog} className="btn btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            onClick={(e) => {
              onSave(draft);
              closeDialog(e);
            }}
            className="btn btn-primary"
          >
            OK
          </button>
        </>
      }
    >
      <fieldset>
        <legend className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Orientation</legend>
        <div className="mt-1.5 flex gap-4">
          {(["portrait", "landscape"] as const).map((o) => (
            <label key={o} className="flex items-center gap-2 capitalize">
              <input type="radio" name="orientation" checked={draft.orientation === o} onChange={() => setDraft({ ...draft, orientation: o })} className="accent-brand-600" />
              {o}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-4 text-xs font-medium text-neutral-600 dark:text-neutral-300">Margins (inches)</p>
      <div className="mt-1.5 grid grid-cols-4 gap-2">{(["top", "bottom", "left", "right"] as const).map(margin)}</div>
      <label className="mt-4 flex items-center gap-3 text-xs font-medium text-neutral-600 dark:text-neutral-300">
        Page color
        <input type="color" value={draft.pageColor} onChange={(e) => setDraft({ ...draft, pageColor: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-neutral-200 p-0.5 dark:border-neutral-700" />
      </label>
      <p className="mt-4 text-xs font-medium text-neutral-600 dark:text-neutral-300">Header and footer distance from edge (inches)</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        {(["headerDistance", "footerDistance"] as const).map((key) => (
          <label key={key} className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
            {key === "headerDistance" ? "Header" : "Footer"}
            <input
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: Math.min(2, Math.max(0, Number(e.target.value) || 0)) })}
              className="field-input mt-1"
            />
          </label>
        ))}
      </div>
      <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400">
        Paper size: US Letter. Saved with the document and used for printing and export.
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Page numbers */

const POSITION_LABEL: Record<PageNumberPosition, string> = {
  "top-left": "Top left",
  "top-center": "Top center",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-center": "Bottom center",
  "bottom-right": "Bottom right",
};

export function PageNumbersDialog({
  value,
  onSave,
  onClose,
}: {
  value: PageSettings["pageNumbers"];
  onSave: (value: PageSettings["pageNumbers"]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({ ...value, enabled: true });
  return (
    <Modal
      title="Page numbers"
      onClose={onClose}
      footer={
        <>
          {value.enabled ? (
            <button
              type="button"
              onClick={(e) => {
                onSave({ ...value, enabled: false });
                closeDialog(e);
              }}
              className="btn btn-secondary mr-auto"
            >
              Remove page numbers
            </button>
          ) : null}
          <button type="button" onClick={closeDialog} className="btn btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            onClick={(e) => {
              onSave(draft);
              closeDialog(e);
            }}
            className="btn btn-primary"
          >
            Apply
          </button>
        </>
      }
    >
      <fieldset>
        <legend className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Position</legend>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {PAGE_NUMBER_POSITIONS.map((p) => (
            <label
              key={p}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                draft.position === p ? "border-brand-300 bg-brand-50 dark:border-neutral-500 dark:bg-neutral-800" : "border-neutral-200 dark:border-neutral-700"
              }`}
            >
              <input type="radio" name="page-number-position" checked={draft.position === p} onChange={() => setDraft({ ...draft, position: p })} className="accent-brand-600" />
              {POSITION_LABEL[p]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-4 block text-xs font-medium text-neutral-600 dark:text-neutral-300">
        Start at
        <input
          type="number"
          min={0}
          max={9999}
          value={draft.startAt}
          onChange={(e) => setDraft({ ...draft, startAt: Math.min(9999, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
          className="field-input mt-1 w-28"
        />
      </label>
      <label className="mt-4 flex items-center gap-2">
        <input type="checkbox" checked={draft.showOnFirstPage} onChange={(e) => setDraft({ ...draft, showOnFirstPage: e.target.checked })} className="accent-brand-600" />
        Show on first page
      </label>
      <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400">
        Numbers are calculated from the laid-out pages and update as the document changes.
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Preferences */

export function PreferencesDialog({ prefs, update, onClose }: { prefs: ViewPrefs; update: (p: Partial<ViewPrefs>) => void; onClose: () => void }) {
  const options: [keyof ViewPrefs, string][] = [
    ["spellcheck", "Check spelling as you type (browser spell checker)"],
    ["wordCount", "Show word count while typing"],
    ["ruler", "Show ruler"],
    ["outline", "Show document outline"],
    ["printLayout", "Show print layout"],
  ];
  return (
    <Modal title="Preferences" onClose={onClose} footer={<button type="button" onClick={closeDialog} className="btn btn-primary">Done</button>}>
      <div className="space-y-3">
        {options.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2.5">
            <input type="checkbox" checked={Boolean(prefs[key])} onChange={(e) => update({ [key]: e.target.checked })} className="accent-brand-600" />
            {label}
          </label>
        ))}
      </div>
      <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400">Saved on this device. They don&apos;t change the document.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Help / About */

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const tips: [string, string][] = [
    ["Saving", "Changes save automatically about a second after you stop typing. The status next to the title shows Saving / All changes saved."],
    ["Formatting", "Use the toolbar or the Format menu. Paragraph styles (Title, Heading 1–6) are in the Styles dropdown."],
    ["Tables", "Insert one from the toolbar grid. Use Format → Table to add or delete rows and columns. Tab moves between cells."],
    ["Images", "Insert → Image uploads PNG/JPEG/GIF/WebP up to 500 KB, or links an image URL. Drag the corners to resize."],
    ["Sharing", "Owners can share from the Share button and choose Can edit or Can view."],
    ["Printing", "File → Print uses your page setup. Page breaks (Insert → Break) start a new printed page."],
  ];
  return (
    <Modal title="Help" size="lg" onClose={onClose}>
      <dl className="space-y-3">
        {tips.map(([k, v]) => (
          <div key={k}>
            <dt className="font-medium">{k}</dt>
            <dd className="text-neutral-600 dark:text-neutral-400">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="About Ajaia Docs" size="sm" onClose={onClose} footer={<button type="button" onClick={closeDialog} className="btn btn-primary">OK</button>}>
      <p>A lightweight collaborative document editor.</p>
      <p className="mt-2 text-neutral-600 dark:text-neutral-400">
        Editing is powered by TipTap (ProseMirror). Documents are stored as HTML and save automatically.
      </p>
    </Modal>
  );
}

export function ImageDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  return (
    <Modal title="Insert image" onClose={onClose}>
      <div className="-mx-3">
        <ImageForm
          onInsert={(src, alt) => {
            insertImage(editor, src, alt);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}
