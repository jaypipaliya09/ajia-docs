"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PAGE_SETTINGS, paperSize, type PageSettings } from "@/lib/page-settings";

/** The page-setup fields edited in File → Page setup (stored on the document). */
export type PageSetup = {
  orientation: PageSettings["orientation"];
  /** Margins in inches. */
  margins: PageSettings["margins"];
  pageColor: string;
  /** Header / footer distance from the page edge, in inches. */
  headerDistance: number;
  footerDistance: number;
};

export function toPageSetup(s: PageSettings): PageSetup {
  return {
    orientation: s.orientation,
    margins: s.margins,
    pageColor: s.pageColor,
    headerDistance: s.header.distance,
    footerDistance: s.footer.distance,
  };
}

export function applyPageSetup(s: PageSettings, p: PageSetup): PageSettings {
  return {
    ...s,
    orientation: p.orientation,
    margins: p.margins,
    pageColor: p.pageColor,
    header: { ...s.header, distance: p.headerDistance },
    footer: { ...s.footer, distance: p.footerDistance },
  };
}

export const DEFAULT_PAGE: PageSetup = toPageSetup(DEFAULT_PAGE_SETTINGS);

/** Editor view settings. Per device (localStorage); they never change the document. */
export type ViewPrefs = {
  zoom: number;
  ruler: boolean;
  outline: boolean;
  printLayout: boolean;
  spellcheck: boolean;
  wordCount: boolean;
};

const DEFAULTS: ViewPrefs = {
  zoom: 100,
  ruler: true,
  outline: false,
  printLayout: true,
  spellcheck: true,
  wordCount: false,
};

const KEY = "ajaia-view-prefs";
const listeners = new Set<() => void>();
let cache: ViewPrefs | null = null;

function read(): ViewPrefs {
  if (cache) return cache;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ViewPrefs>;
    cache = { ...DEFAULTS, ...stored };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

function write(patch: Partial<ViewPrefs>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage unavailable (private mode): keep the in-memory value.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useViewPrefs() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  const update = useCallback((patch: Partial<ViewPrefs>) => write(patch), []);
  return [prefs, update] as const;
}

/** Page size in inches for US Letter. */
export function pageSize(page: Pick<PageSetup, "orientation">) {
  return paperSize(page);
}
