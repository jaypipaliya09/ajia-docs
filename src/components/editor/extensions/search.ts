import { Extension } from "@tiptap/react";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

export type SearchMatch = { from: number; to: number };

type SearchState = {
  term: string;
  caseSensitive: boolean;
  index: number;
  matches: SearchMatch[];
  decorations: DecorationSet;
};

type SearchMeta = Partial<Pick<SearchState, "term" | "caseSensitive" | "index">>;

export const searchKey = new PluginKey<SearchState>("search");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    search: {
      setSearch: (term: string, caseSensitive?: boolean) => ReturnType;
      clearSearch: () => ReturnType;
      goToMatch: (direction: 1 | -1) => ReturnType;
      replaceMatch: (replacement: string) => ReturnType;
      replaceAllMatches: (replacement: string) => ReturnType;
    };
  }
}

/** Finds all occurrences of `term` inside text blocks (matches never span blocks). */
export function findMatches(doc: PMNode, term: string, caseSensitive: boolean): SearchMatch[] {
  if (!term) return [];
  const needle = caseSensitive ? term : term.toLowerCase();
  const matches: SearchMatch[] = [];

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const positions: number[] = [];
    node.forEach((child, offset) => {
      const start = pos + 1 + offset;
      if (child.isText && child.text) {
        for (let i = 0; i < child.text.length; i++) positions.push(start + i);
        text += child.text;
      } else {
        positions.push(start);
        text += "￼"; // placeholder for inline atoms so they never match
      }
    });
    const haystack = caseSensitive ? text : text.toLowerCase();
    let at = haystack.indexOf(needle);
    while (at !== -1) {
      matches.push({ from: positions[at], to: positions[at + needle.length - 1] + 1 });
      at = haystack.indexOf(needle, at + needle.length);
    }
    return false;
  });
  return matches;
}

function build(doc: PMNode, term: string, caseSensitive: boolean, index: number): SearchState {
  const matches = findMatches(doc, term, caseSensitive);
  const current = matches.length ? Math.min(Math.max(index, 0), matches.length - 1) : -1;
  const decorations = DecorationSet.create(
    doc,
    matches.map((m, i) =>
      Decoration.inline(m.from, m.to, { class: i === current ? "search-match search-match-current" : "search-match" }),
    ),
  );
  return { term, caseSensitive, index: current, matches, decorations };
}

export function getSearchState(state: EditorState) {
  return searchKey.getState(state);
}

/** Find & replace: highlights matches with decorations and exposes navigation/replace commands. */
export const Search = Extension.create({
  name: "search",

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: (_, { doc }) => build(doc, "", false, 0),
          apply(tr, prev) {
            const meta = tr.getMeta(searchKey) as SearchMeta | undefined;
            if (meta) {
              return build(
                tr.doc,
                meta.term ?? prev.term,
                meta.caseSensitive ?? prev.caseSensitive,
                meta.index ?? prev.index,
              );
            }
            if (tr.docChanged && prev.term) return build(tr.doc, prev.term, prev.caseSensitive, prev.index);
            return prev;
          },
        },
        props: {
          decorations: (state) => searchKey.getState(state)?.decorations,
        },
      }),
    ];
  },

  addCommands() {
    const select = (tr: import("@tiptap/pm/state").Transaction, match: SearchMatch | undefined) => {
      if (match) tr.setSelection(TextSelection.create(tr.doc, match.from, match.to)).scrollIntoView();
    };

    return {
      setSearch:
        (term, caseSensitive = false) =>
        ({ state, tr, dispatch }) => {
          if (!dispatch) return true;
          // Start at the first match after the cursor, like browser find.
          const matches = findMatches(state.doc, term, caseSensitive);
          const after = matches.findIndex((m) => m.from >= state.selection.from);
          const index = after === -1 ? 0 : after;
          tr.setMeta(searchKey, { term, caseSensitive, index } satisfies SearchMeta);
          select(tr, matches[index]);
          dispatch(tr);
          return true;
        },

      clearSearch:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(searchKey, { term: "", index: 0 } satisfies SearchMeta));
          return true;
        },

      goToMatch:
        (direction) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          if (!search?.matches.length) return false;
          const count = search.matches.length;
          const index = (search.index + direction + count) % count;
          if (dispatch) {
            tr.setMeta(searchKey, { index } satisfies SearchMeta);
            select(tr, search.matches[index]);
            dispatch(tr);
          }
          return true;
        },

      replaceMatch:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          const match = search?.matches[search.index];
          if (!search || !match) return false;
          if (dispatch) {
            if (replacement) tr.insertText(replacement, match.from, match.to);
            else tr.delete(match.from, match.to);
            // Next match now sits at the same index (or wraps to the start).
            const next = findMatches(tr.doc, search.term, search.caseSensitive);
            const index = next.length ? search.index % next.length : 0;
            tr.setMeta(searchKey, { index } satisfies SearchMeta);
            select(tr, next[index]);
            dispatch(tr);
          }
          return true;
        },

      replaceAllMatches:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          if (!search?.matches.length) return false;
          if (dispatch) {
            for (const match of [...search.matches].reverse()) {
              if (replacement) tr.insertText(replacement, match.from, match.to);
              else tr.delete(match.from, match.to);
            }
            tr.setMeta(searchKey, { index: 0 } satisfies SearchMeta);
            dispatch(tr);
          }
          return true;
        },
    };
  },
});
