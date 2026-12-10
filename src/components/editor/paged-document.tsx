"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EditorContent, type Editor } from "@tiptap/react";
import { X } from "lucide-react";
import {
  hasContent,
  pageNumberFor,
  paperSize,
  regionHtml,
  type PageSettings,
} from "@/lib/page-settings";
import { Ruler } from "./page-chrome";
import { RegionEditor } from "./region-editor";
import { sanitizeHtml } from "./safe-html";

export const PX_PER_IN = 96;
export const PAGE_GAP = 20;
/** Space kept between a header/footer and the body text. */
const REGION_GAP = 12;

export type Region = "header" | "footer";
export type RegionEdit = { region: Region; page: number };

type Props = {
  editor: Editor;
  settings: PageSettings;
  editable: boolean;
  /** Paged ("print layout") view; when off, a single continuous page without headers/footers. */
  paged: boolean;
  showRuler: boolean;
  /** User zoom in percent. */
  zoom: number;
  regionEdit: RegionEdit | null;
  onRegionEdit: (edit: RegionEdit | null) => void;
  onSettingsChange: (next: PageSettings) => void;
  onRegionEditorChange: (editor: Editor | null) => void;
};

export function PagedDocument(props: Props) {
  const { editor, settings, paged, showRuler, zoom } = props;
  const outerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const paper = paperSize(settings);
  const pageWidth = paper.width * PX_PER_IN;

  // Shrink pages to fit narrow screens (on top of the user's zoom).
  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => setFit(Math.min(1, Math.max(0.3, (el.clientWidth - 16) / pageWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWidth]);

  const scale = (zoom / 100) * fit;
  const background = settings.pageColor.toLowerCase() !== "#ffffff" ? settings.pageColor : undefined;

  return (
    <div ref={outerRef} className="w-full overflow-x-auto">
      <div className="doc-zoom mx-auto w-fit" style={{ zoom: scale }}>
        {showRuler && paged ? (
          <div className="no-print sticky top-0 z-30">
            <Ruler page={settings} />
          </div>
        ) : null}
        {paged ? (
          <Pages {...props} background={background} />
        ) : (
          <div
            className="doc-page rounded-xl border border-neutral-200 bg-white px-12 py-10 text-neutral-900 dark:border-neutral-800 dark:bg-[#141417] dark:text-neutral-100"
            style={{ width: pageWidth, ...(background ? { backgroundColor: background, color: "#171717" } : {}) }}
          >
            <EditorContent editor={editor} />
          </div>
        )}
      </div>
    </div>
  );
}

function Pages({
  editor,
  settings,
  editable,
  regionEdit,
  onRegionEdit,
  onSettingsChange,
  onRegionEditorChange,
  background,
}: Props & { background?: string }) {
  const paper = paperSize(settings);
  const pageWidth = paper.width * PX_PER_IN;
  const pageHeight = paper.height * PX_PER_IN;
  const stride = pageHeight + PAGE_GAP;
  const margins = {
    top: settings.margins.top * PX_PER_IN,
    bottom: settings.margins.bottom * PX_PER_IN,
    left: settings.margins.left * PX_PER_IN,
    right: settings.margins.right * PX_PER_IN,
  };

  const [pageCount, setPageCount] = useState(1);
  const [regionHeights, setRegionHeights] = useState({ header: 0, footer: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  // Body text starts below the header and ends above the footer, never under them.
  const headerTop = settings.header.distance * PX_PER_IN;
  const footerBottom = settings.footer.distance * PX_PER_IN;
  const top = Math.max(margins.top, regionHeights.header ? headerTop + regionHeights.header + REGION_GAP : 0);
  const bottom = Math.max(margins.bottom, regionHeights.footer ? footerBottom + regionHeights.footer + REGION_GAP : 0);
  const contentHeight = Math.max(PX_PER_IN, pageHeight - top - bottom);

  useEffect(() => {
    editor.commands.configurePagination({ enabled: true, geometry: { contentHeight, stride }, onLayout: setPageCount });
  }, [editor, contentHeight, stride]);

  useEffect(
    () => () => {
      if (!editor.isDestroyed) editor.commands.configurePagination({ enabled: false, geometry: { contentHeight: 0, stride: 0 } });
    },
    [editor],
  );

  // Measure the tallest header and footer (they push the body text away).
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const max = (region: Region) =>
        Math.max(0, ...[...el.querySelectorAll<HTMLElement>(`[data-region-content="${region}"]`)].map((n) => n.offsetHeight));
      const next = { header: max("header"), footer: max("footer") };
      setRegionHeights((prev) => (prev.header === next.header && prev.footer === next.footer ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    el.querySelectorAll("[data-region-content]").forEach((n) => ro.observe(n));
    return () => ro.disconnect();
  }, [pageCount, settings, regionEdit]);

  const pages = Array.from({ length: pageCount }, (_, i) => i);

  // Clicking empty page space (below the text, between pages) puts the cursor in the body.
  const onMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest(".ProseMirror, [data-region]")) return;
    e.preventDefault();
    editor.commands.focus("end");
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={onMouseDown}
      className="paged relative"
      style={{ width: pageWidth, height: pageCount * stride - PAGE_GAP, overflowAnchor: "none" }}
    >
      {pages.map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="page-sheet absolute left-0 border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-[#141417]"
          style={{ top: i * stride, width: pageWidth, height: pageHeight, ...(background ? { backgroundColor: background } : {}) }}
        />
      ))}

      <div
        className={`relative z-10 ${background ? "text-neutral-900" : "text-neutral-900 dark:text-neutral-100"}`}
        style={{
          paddingTop: top,
          paddingLeft: margins.left,
          paddingRight: margins.right,
          ["--page-content-height" as string]: `${contentHeight}px`,
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {pages.map((i) =>
        (["header", "footer"] as const).map((region) => (
          <RegionBox
            key={`${region}-${i}`}
            region={region}
            page={i}
            settings={settings}
            editable={editable}
            editing={regionEdit?.region === region && regionEdit.page === i}
            style={{
              left: margins.left,
              width: pageWidth - margins.left - margins.right,
              ...(region === "header"
                ? { top: i * stride + headerTop }
                : { top: i * stride + pageHeight - footerBottom, transform: "translateY(-100%)" }),
            }}
            zone={
              region === "header"
                ? { top: i * stride, height: top }
                : { top: i * stride + pageHeight - bottom, height: bottom }
            }
            onEdit={() => onRegionEdit({ region, page: i })}
            onExit={() => {
              onRegionEdit(null);
              editor.commands.focus();
            }}
            onSettingsChange={onSettingsChange}
            onRegionEditorChange={onRegionEditorChange}
            textColor={background ? "#171717" : undefined}
          />
        )),
      )}
    </div>
  );
}

function RegionBox({
  region,
  page,
  settings,
  editable,
  editing,
  style,
  zone,
  onEdit,
  onExit,
  onSettingsChange,
  onRegionEditorChange,
  textColor,
}: {
  region: Region;
  page: number;
  settings: PageSettings;
  editable: boolean;
  editing: boolean;
  style: React.CSSProperties;
  zone: { top: number; height: number };
  onEdit: () => void;
  onExit: () => void;
  onSettingsChange: (next: PageSettings) => void;
  onRegionEditorChange: (editor: Editor | null) => void;
  textColor?: string;
}) {
  const label = region === "header" ? "Header" : "Footer";
  const first = settings.differentFirstPage && page === 0;
  const html = regionHtml(settings, region, page);
  const safe = useMemo(() => sanitizeHtml(html), [html]);
  const number = pageNumberFor(settings, page);
  const [vertical, align] = settings.pageNumbers.position.split("-") as ["top" | "bottom", "left" | "center" | "right"];
  const numberHere = number !== null && (vertical === "top") === (region === "header");
  const visible = editing || hasContent(html) || numberHere;

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const onChange = useCallback(
    (next: string) => {
      const s = settingsRef.current;
      const key = first ? "firstHtml" : "html";
      onSettingsChange({ ...s, [region]: { ...s[region], [key]: next } });
    },
    [first, region, onSettingsChange],
  );

  const numberRow = numberHere ? (
    <div className="page-number" style={{ textAlign: align }}>
      {number}
    </div>
  ) : null;

  return (
    <>
      {editable && !editing ? (
        <div
          data-region={region}
          className="no-print absolute right-0 left-0 z-20"
          style={{ top: zone.top, height: zone.height }}
          title={`Double-click to edit the ${label.toLowerCase()}`}
          onDoubleClick={onEdit}
        />
      ) : null}
      {visible ? (
        <div
          data-region={region}
          className={`region-box absolute z-20 ${editing ? "region-box-editing" : ""}`}
          style={{ ...style, color: textColor }}
          onDoubleClick={editable && !editing ? onEdit : undefined}
        >
          <div data-region-content={region}>
            {region === "header" ? numberRow : null}
            {editing ? (
              <RegionEditor
                key={`${region}-${first}`}
                label={first ? `First page ${label.toLowerCase()}` : label}
                initialHtml={html}
                onChange={onChange}
                onReady={onRegionEditorChange}
                onExit={onExit}
              />
            ) : safe ? (
              <div className="tiptap-content region-content" dangerouslySetInnerHTML={{ __html: safe }} />
            ) : null}
            {region === "footer" ? numberRow : null}
          </div>
          {editing ? (
            <RegionOptions region={region} first={first} settings={settings} onSettingsChange={onSettingsChange} onClose={onExit} />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function RegionOptions({
  region,
  first,
  settings,
  onSettingsChange,
  onClose,
}: {
  region: Region;
  first: boolean;
  settings: PageSettings;
  onSettingsChange: (next: PageSettings) => void;
  onClose: () => void;
}) {
  const label = region === "header" ? "Header" : "Footer";
  return (
    <div
      className={`no-print absolute right-0 left-0 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-brand-200 bg-white px-2.5 py-1.5 text-xs text-neutral-700 shadow-md dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 ${
        // Sit in the page margin, outside the body text.
        region === "header" ? "bottom-full mb-2" : "top-full mt-2"
      }`}
      onMouseDown={(e) => {
        // Keep focus in the header/footer editor, except for form fields.
        if (!(e.target as HTMLElement).closest("input")) e.preventDefault();
      }}
    >
      <span className="font-semibold">{first ? `First page ${label.toLowerCase()}` : label}</span>
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={settings.differentFirstPage}
          onChange={(e) => onSettingsChange({ ...settings, differentFirstPage: e.target.checked })}
          className="accent-brand-600"
        />
        Different first page
      </label>
      <label className="flex items-center gap-1.5">
        Distance from edge
        <input
          type="number"
          min={0}
          max={2}
          step={0.1}
          value={settings[region].distance}
          onChange={(e) =>
            onSettingsChange({
              ...settings,
              [region]: { ...settings[region], distance: Math.min(2, Math.max(0, Number(e.target.value) || 0)) },
            })
          }
          className="h-6 w-14 rounded border border-neutral-200 px-1 dark:border-neutral-700 dark:bg-neutral-900"
        />
        in
      </label>
      <button
        type="button"
        onClick={() => {
          onSettingsChange({ ...settings, [region]: { ...settings[region], html: "", firstHtml: "" } });
          onClose();
        }}
        className="cursor-pointer rounded px-1.5 py-0.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
      >
        Remove {label.toLowerCase()}
      </button>
      <button type="button" onClick={onClose} aria-label={`Close ${label.toLowerCase()}`} className="ml-auto cursor-pointer rounded p-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
