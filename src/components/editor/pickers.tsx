"use client";

import { useState } from "react";
import { Ban } from "lucide-react";
import { COLOR_PALETTE, normalizeUrl } from "./formatting";
import { keepEditorFocus } from "./ui";

/* ------------------------------------------------------------------ Color picker */

type ColorPickerProps = {
  value: string | null;
  resetLabel: string;
  onPick: (color: string | null) => void;
};

export function ColorPicker({ value, resetLabel, onPick }: ColorPickerProps) {
  const [custom, setCustom] = useState(value && value.startsWith("#") ? value : "#dc2626");
  const current = value?.toLowerCase();

  return (
    <div className="w-[15.5rem] px-3 py-1">
      <button
        type="button"
        onMouseDown={keepEditorFocus}
        onClick={() => onPick(null)}
        className="mb-2 flex w-full cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <Ban className="h-4 w-4 text-neutral-500" aria-hidden="true" />
        {resetLabel}
      </button>
      <div className="grid grid-cols-10 gap-1" role="listbox" aria-label="Colors">
        {COLOR_PALETTE.flat().map((color) => (
          <button
            key={color}
            type="button"
            role="option"
            aria-selected={current === color}
            aria-label={color}
            title={color}
            onMouseDown={keepEditorFocus}
            onClick={() => onPick(color)}
            style={{ backgroundColor: color }}
            className="h-5 w-5 cursor-pointer rounded-full border border-black/10 transition-transform hover:scale-110 aria-selected:ring-2 aria-selected:ring-brand-500 aria-selected:ring-offset-1 dark:border-white/15"
          />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-neutral-200 pt-2.5 dark:border-neutral-700">
        <label className="flex flex-1 items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
          Custom
          <input
            type="color"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="h-7 w-9 cursor-pointer rounded border border-neutral-200 bg-transparent p-0.5 dark:border-neutral-700"
          />
          <span className="font-mono">{custom}</span>
        </label>
        <button type="button" onClick={() => onPick(custom)} className="btn btn-secondary h-7 px-2.5 text-xs">
          Apply
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Table grid */

const GRID_ROWS = 8;
const GRID_COLS = 10;

export function TableGridPicker({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [hover, setHover] = useState({ rows: 1, cols: 1 });

  return (
    <div className="px-3 py-1" onMouseLeave={() => setHover({ rows: 1, cols: 1 })}>
      <div
        className="grid gap-0.5"
        style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1.125rem)` }}
        role="grid"
        aria-label="Table size"
      >
        {Array.from({ length: GRID_ROWS * GRID_COLS }, (_, i) => {
          const row = Math.floor(i / GRID_COLS) + 1;
          const col = (i % GRID_COLS) + 1;
          const on = row <= hover.rows && col <= hover.cols;
          return (
            <button
              key={i}
              type="button"
              aria-label={`${row} by ${col} table`}
              onMouseDown={keepEditorFocus}
              onMouseEnter={() => setHover({ rows: row, cols: col })}
              onFocus={() => setHover({ rows: row, cols: col })}
              onClick={() => onPick(row, col)}
              className={`h-4.5 w-4.5 cursor-pointer rounded-[2px] border ${
                on
                  ? "border-brand-500 bg-brand-100 dark:border-neutral-300 dark:bg-neutral-600"
                  : "border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-900"
              }`}
            />
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs text-neutral-600 dark:text-neutral-300">
        {hover.cols} × {hover.rows}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ Link form */

type LinkFormProps = {
  initialUrl: string;
  initialText: string;
  /** Text field only when nothing is selected (the link needs visible text). */
  needsText: boolean;
  hasLink: boolean;
  onApply: (url: string, text: string) => void;
  onRemove: () => void;
};

export function LinkForm({ initialUrl, initialText, needsText, hasLink, onApply, onRemove }: LinkFormProps) {
  const [url, setUrl] = useState(initialUrl);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError("Enter a valid http(s) or mailto link");
      return;
    }
    onApply(normalized, text.trim());
  }

  return (
    <form onSubmit={submit} className="w-80 space-y-2 px-3 py-1.5">
      {needsText ? (
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
          Text
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Text to display"
            className="field-input mt-1"
          />
        </label>
      ) : null}
      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
        Link
        <input
          autoFocus
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          placeholder="Paste or type a link"
          className="field-input mt-1"
          aria-invalid={Boolean(error)}
        />
      </label>
      {error ? (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-1">
        {hasLink ? (
          <button type="button" onClick={onRemove} className="btn btn-secondary h-8 px-3 text-xs">
            Remove link
          </button>
        ) : null}
        <button type="submit" className="btn btn-primary h-8 px-3 text-xs">
          Apply
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ Image form */

export const MAX_IMAGE_BYTES = 500 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image"));
    reader.readAsDataURL(file);
  });
}

export function ImageForm({ onInsert }: { onInsert: (src: string, alt: string) => void }) {
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setError("Use a PNG, JPEG, GIF or WebP image");
    if (file.size > MAX_IMAGE_BYTES) return setError("Images must be 500 KB or smaller");
    try {
      onInsert(await readAsDataUrl(file), alt || file.name.replace(/\.[^.]+$/, ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the image");
    }
  }

  function submitUrl(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeUrl(url);
    if (!normalized || normalized.startsWith("mailto:")) return setError("Enter a valid image URL (http or https)");
    onInsert(normalized, alt.trim());
  }

  return (
    <div className="w-80 space-y-3 px-3 py-1.5">
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-brand-200 bg-brand-50/50 px-3 py-4 text-center text-sm text-brand-700 hover:bg-brand-50 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-300">
        <span className="font-medium">Upload from computer</span>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">PNG, JPEG, GIF, WebP · max 500 KB</span>
        <input type="file" accept={IMAGE_TYPES.join(",")} onChange={onFile} className="sr-only" />
      </label>
      <form onSubmit={submitUrl} className="space-y-2">
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
          Or by URL
          <input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            placeholder="https://…"
            className="field-input mt-1"
          />
        </label>
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">
          Alt text (for screen readers)
          <input value={alt} onChange={(e) => setAlt(e.target.value)} className="field-input mt-1" />
        </label>
        {error ? (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary h-8 px-3 text-xs">
            Insert image
          </button>
        </div>
      </form>
    </div>
  );
}
