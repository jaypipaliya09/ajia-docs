/**
 * Pure page-layout maths for the paginated editor (no DOM, unit-tested).
 *
 * The body is one ProseMirror document rendered in one column. We measure each "breakable"
 * block's natural position (with no spacers), then decide where pages end and how much vertical
 * space to insert before a block so that it starts at the top of the next page's content area.
 *
 * Coordinates are CSS px relative to the top of the body content on page 1.
 * Page i's content area spans [i * stride, i * stride + contentHeight], where
 * stride = page height + gap between pages, and contentHeight = page height − top − bottom margin.
 */

export type MeasuredBlock = {
  /** Document position before the block (where a spacer widget would go). */
  pos: number;
  /** Border-box top and bottom, relative to the body origin, measured without spacers. */
  top: number;
  bottom: number;
  /** Explicit page break node: the next block starts a new page. */
  pageBreak?: boolean;
  /**
   * Vertical margin that stops collapsing once a spacer separates this block from the previous
   * one (min of previous margin-bottom and this margin-top). Subtracted so the shift is exact.
   */
  collapse?: number;
};

export type PageGeometry = { contentHeight: number; stride: number };

export type Spacer = { pos: number; height: number };

export type PageLayout = { spacers: Spacer[]; pageCount: number };

const EPSILON = 0.5;

export function computePageLayout(blocks: MeasuredBlock[], geometry: PageGeometry): PageLayout {
  const { contentHeight, stride } = geometry;
  if (contentHeight <= 0 || stride <= 0) return { spacers: [], pageCount: 1 };

  const spacers: Spacer[] = [];
  let offset = 0; // total spacer height inserted so far
  let page = 0;
  let forceNewPage = false;
  let lastBottom = 0;

  for (const block of blocks) {
    if (block.pageBreak) {
      forceNewPage = true;
      lastBottom = Math.max(lastBottom, block.bottom + offset);
      continue;
    }

    const top = block.top + offset;
    const bottom = block.bottom + offset;
    const pageStart = page * stride;
    const pageEnd = pageStart + contentHeight;

    // A block that doesn't fit moves to the next page, unless it already starts at the top of
    // a page (then it is taller than a page and has to overflow).
    const overflows = bottom > pageEnd + EPSILON && top > pageStart + EPSILON;
    if (forceNewPage || overflows) {
      const nextPage = page + 1;
      const height = Math.max(0, nextPage * stride - top - (block.collapse ?? 0));
      spacers.push({ pos: block.pos, height });
      offset += height;
      page = nextPage;
      forceNewPage = false;
    }

    const placedBottom = block.bottom + offset;
    lastBottom = Math.max(lastBottom, placedBottom);
    // A block taller than the page spills onto the following page(s); continue after it.
    while (placedBottom > page * stride + contentHeight + EPSILON && placedBottom > (page + 1) * stride) {
      page += 1;
    }
  }

  if (forceNewPage) page += 1; // trailing page break: an (empty) new page
  const pageCount = Math.max(page + 1, Math.floor(Math.max(0, lastBottom - EPSILON) / stride) + 1);
  return { spacers, pageCount };
}

export function sameLayout(a: Spacer[], b: Spacer[]) {
  return a.length === b.length && a.every((s, i) => s.pos === b[i].pos && Math.abs(s.height - b[i].height) < 1);
}
