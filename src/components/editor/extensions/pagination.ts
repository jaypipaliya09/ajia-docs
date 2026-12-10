import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { computePageLayout, type MeasuredBlock, type PageGeometry, type Spacer } from "../pagination-layout";

/**
 * Real pagination for the single body editor.
 *
 * After every layout-affecting change we measure where each breakable block actually renders
 * and insert spacer widgets so blocks that would cross a page boundary (or follow a page break
 * node) start at the top of the next page. The page sheets, headers, footers and page numbers
 * are drawn behind/around the editor by <PagedDocument>, using the page count reported here.
 *
 * Spacers are decorations, not document content: the saved HTML only contains real nodes
 * (including explicit page breaks), so pagination always reflows from the current content.
 */

type PaginationState = { decorations: DecorationSet; spacers: Spacer[] };

type Meta = { spacers: Spacer[] };

export type PaginationOptions = Record<string, never>;

export type PaginationStorage = {
  enabled: boolean;
  geometry: PageGeometry;
  onLayout?: (pageCount: number) => void;
  /** Re-measure soon (set by the plugin view). */
  schedule: () => void;
};

declare module "@tiptap/core" {
  interface Storage {
    pagination: PaginationStorage;
  }
  interface Commands<ReturnType> {
    pagination: {
      /** Turn pagination on/off or change page geometry; triggers a re-layout. */
      configurePagination: (config: {
        enabled: boolean;
        geometry: PageGeometry;
        onLayout?: (pageCount: number) => void;
      }) => ReturnType;
    };
  }
}

export const paginationKey = new PluginKey<PaginationState>("pagination");

const BREAKABLE_CONTAINERS = new Set(["table", "listItem", "taskItem"]);

function buildDecorations(state: EditorState, spacers: Spacer[]) {
  return DecorationSet.create(
    state.doc,
    spacers.map(({ pos, height }) =>
      Decoration.widget(
        pos,
        () => {
          const el = document.createElement("div");
          el.className = "page-spacer";
          el.style.height = `${height}px`;
          el.contentEditable = "false";
          el.setAttribute("aria-hidden", "true");
          return el;
        },
        { side: -1, key: `page-spacer-${pos}-${Math.round(height)}`, ignoreSelection: true },
      ),
    ),
  );
}

/** Measures each breakable block's natural position. Spacers must be cleared first. */
export function measureBlocks(view: EditorView): MeasuredBlock[] {
  const root = view.dom as HTMLElement;
  const rootRect = root.getBoundingClientRect();
  // CSS zoom: rects are zoomed, offset sizes are not.
  const scale = root.offsetWidth ? rootRect.width / root.offsetWidth : 1;
  const blocks: MeasuredBlock[] = [];

  view.state.doc.descendants((node, pos) => {
    const name = node.type.name;
    const breakable = node.isTextblock || BREAKABLE_CONTAINERS.has(name) || (node.isBlock && node.isAtom);
    if (!breakable) return true;

    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return false;
    const rect = dom.getBoundingClientRect();
    const pageBreak = name === "pageBreak";
    if (rect.height === 0 && !pageBreak) return false;

    let collapse = 0;
    const prev = dom.previousElementSibling;
    if (prev) {
      const marginTop = parseFloat(getComputedStyle(dom).marginTop) || 0;
      const marginBottom = parseFloat(getComputedStyle(prev).marginBottom) || 0;
      if (marginTop > 0 && marginBottom > 0) collapse = Math.min(marginTop, marginBottom) / scale;
    }

    blocks.push({
      pos,
      top: (rect.top - rootRect.top) / scale,
      bottom: (rect.bottom - rootRect.top) / scale,
      pageBreak,
      collapse,
    });
    return false;
  });
  return blocks;
}

export const Pagination = Extension.create<PaginationOptions, PaginationStorage>({
  name: "pagination",

  addStorage() {
    return {
      enabled: false,
      geometry: { contentHeight: 0, stride: 0 },
      onLayout: undefined,
      schedule: () => {},
    };
  },

  addCommands() {
    return {
      configurePagination:
        ({ enabled, geometry, onLayout }) =>
        () => {
          const storage = this.storage;
          storage.onLayout = onLayout;
          const changed =
            storage.enabled !== enabled ||
            storage.geometry.contentHeight !== geometry.contentHeight ||
            storage.geometry.stride !== geometry.stride;
          storage.enabled = enabled;
          storage.geometry = geometry;
          if (changed) storage.schedule();
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;

    return [
      new Plugin<PaginationState>({
        key: paginationKey,
        state: {
          init: () => ({ decorations: DecorationSet.empty, spacers: [] }),
          apply(tr, value, _old, newState) {
            const meta = tr.getMeta(paginationKey) as Meta | undefined;
            if (meta) return { decorations: buildDecorations(newState, meta.spacers), spacers: meta.spacers };
            if (!tr.docChanged) return value;
            // Keep spacers in place (mapped) until the next measurement.
            const decorations = value.decorations.map(tr.mapping, tr.doc);
            const spacers = value.spacers
              .map((s) => ({ ...s, pos: tr.mapping.map(s.pos, -1) }))
              .filter((s, i, all) => i === 0 || s.pos !== all[i - 1].pos);
            return { decorations, spacers };
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state)?.decorations,
        },
        view(view) {
          let frame = 0;
          let retry: ReturnType<typeof setTimeout> | undefined;
          let lastWidth = 0;

          const setSpacers = (spacers: Spacer[]) => {
            view.dispatch(view.state.tr.setMeta(paginationKey, { spacers } satisfies Meta).setMeta("addToHistory", false));
          };

          const measure = () => {
            frame = 0;
            if (view.isDestroyed) return;
            if (view.composing) {
              retry = setTimeout(schedule, 250); // don't disturb IME input
              return;
            }
            const current = paginationKey.getState(view.state)?.spacers ?? [];
            if (!storage.enabled) {
              if (current.length) setSpacers([]);
              storage.onLayout?.(1);
              return;
            }
            // Clear, measure natural positions, then lay out — all before the next paint.
            if (current.length) setSpacers([]);
            const layout = computePageLayout(measureBlocks(view), storage.geometry);
            if (layout.spacers.length || current.length) setSpacers(layout.spacers);
            storage.onLayout?.(layout.pageCount);
          };

          function schedule() {
            if (frame || view.isDestroyed) return;
            frame = requestAnimationFrame(measure);
          }
          storage.schedule = schedule;

          // Width changes (zoom, window, margins) re-wrap text.
          const resizeObserver =
            typeof ResizeObserver === "undefined"
              ? null
              : new ResizeObserver(([entry]) => {
                  const width = Math.round(entry.contentRect.width);
                  if (width !== lastWidth) {
                    lastWidth = width;
                    schedule();
                  }
                });
          resizeObserver?.observe(view.dom);
          // Images change height when they finish loading.
          const onLoad = () => schedule();
          view.dom.addEventListener("load", onLoad, true);
          void (typeof document !== "undefined" ? document.fonts?.ready.then(schedule) : undefined);
          schedule();

          return {
            update(updatedView, prevState) {
              if (updatedView.state.doc !== prevState.doc) schedule();
            },
            destroy() {
              if (frame) cancelAnimationFrame(frame);
              clearTimeout(retry);
              resizeObserver?.disconnect();
              view.dom.removeEventListener("load", onLoad, true);
              storage.schedule = () => {};
            },
          };
        },
      }),
    ];
  },
});
