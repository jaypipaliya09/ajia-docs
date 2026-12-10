"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEditor, type Editor } from "@tiptap/react";
import { createDocAction } from "@/app/actions";
import { canEdit } from "@/lib/access";
import { apiFetch, jsonBody } from "@/lib/api-client";
import { createAutosaver, type SaveStatus } from "@/lib/autosave";
import type { AccessLevel, EditorDoc, UserSummary } from "@/lib/types";
import { MAX_TITLE } from "@/lib/validation";
import type { PageSettings } from "@/lib/page-settings";
import type { ExportFormatId } from "@/lib/export/formats";
import { createExtensions, type EditorShortcutHandlers } from "./editor/extensions";
import { FormattingToolbar } from "./editor/formatting-toolbar";
import { MenuBar, type MenuBarActions } from "./editor/menu-bar";
import { Outline, WordCountBadge } from "./editor/page-chrome";
import { PagedDocument, type RegionEdit } from "./editor/paged-document";
import { exportDocument, printDocument } from "./editor/export-document";
import {
  AboutDialog,
  DocumentDetailsDialog,
  FindReplacePanel,
  HelpDialog,
  ImageDialog,
  PageNumbersDialog,
  PageSetupDialog,
  PreferencesDialog,
  ShortcutsDialog,
  SpecialCharactersDialog,
  WordCountDialog,
  type DialogName,
} from "./editor/dialogs";
import { applyPageSetup, toPageSetup, useViewPrefs } from "./editor/view-prefs";
import { ShareDialog } from "./share-dialog";
import { ThemeToggle } from "./theme-toggle";

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "All changes saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  error: "Save failed",
};

const STATUS_DOT: Record<SaveStatus, string> = {
  saved: "bg-emerald-500",
  unsaved: "bg-amber-500",
  saving: "bg-sky-500 animate-pulse",
  error: "bg-red-500",
};

function accessLabel(access: AccessLevel) {
  if (access === "owner") return "Owner";
  return access === "EDITOR" ? "Can edit" : "View only";
}

type Props = {
  doc: EditorDoc;
  access: AccessLevel;
  shareableUsers: UserSummary[];
};

export function DocumentEditor({ doc, access, shareableUsers }: Props) {
  const router = useRouter();
  const editable = canEdit(access);
  const isOwner = access === "owner";

  const [status, setStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState(doc.updatedAt);
  const [title, setTitle] = useState(doc.title);
  const [shares, setShares] = useState(doc.shares);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [creating, startCreate] = useTransition();
  const [prefs, updatePrefs] = useViewPrefs();
  const [pageSettings, setPageSettings] = useState<PageSettings>(doc.pageSettings);
  const [regionEdit, setRegionEdit] = useState<RegionEdit | null>(null);
  const [regionEditor, setRegionEditor] = useState<Editor | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const pageSettingsRef = useRef(doc.pageSettings);
  const savedTitle = useRef(doc.title);
  const titleRef = useRef<HTMLInputElement>(null);

  const [saver] = useState(() =>
    createAutosaver({
      save: (patch) => apiFetch(`/api/documents/${doc.id}`, jsonBody("PATCH", patch)).then(() => undefined),
      onStatus: (next, error) => {
        setStatus(next);
        setSaveError(next === "error" ? (error ?? "Could not save") : null);
        if (next === "saved") setLastSavedAt(new Date().toISOString());
      },
    }),
  );

  // One extension set per editor instance. Shortcuts only call stable state setters.
  const [extensions] = useState(() => {
    const handlers: EditorShortcutHandlers = {
      onWordCount: () => setDialog("wordCount"),
      onShortcuts: () => setDialog("shortcuts"),
      ...(editable ? { onLink: () => setLinkOpen(true), onFind: () => setDialog("find") } : {}),
    };
    return createExtensions({ current: handlers }, { editable, paginate: true });
  });

  const editor = useEditor({
    extensions,
    content: doc.content,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "tiptap-content",
        "aria-label": "Document body",
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: e }) => saver.schedule({ content: e.getHTML() }),
  });

  /** Page layout, headers/footers and page numbers are saved with the document. */
  const updatePageSettings = useCallback(
    (next: PageSettings) => {
      if (!editable) return;
      pageSettingsRef.current = next;
      setPageSettings(next);
      saver.schedule({ pageSettings: next });
    },
    [editable, saver],
  );

  // Typing in the body ends header/footer editing (like Google Docs).
  useEffect(() => {
    if (!editor) return;
    const onFocus = () => setRegionEdit(null);
    editor.on("focus", onFocus);
    return () => {
      editor.off("focus", onFocus);
    };
  }, [editor]);

  const editRegion = useCallback(
    (region: RegionEdit["region"]) => {
      updatePrefs({ printLayout: true });
      setRegionEdit({ region, page: 0 });
    },
    [updatePrefs],
  );

  async function runExport(format: ExportFormatId) {
    if (!editor || exporting) return;
    setExporting(format);
    try {
      await exportDocument({ format, editor, title, settings: pageSettingsRef.current });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  async function runPrint() {
    if (!editor || exporting) return;
    setExporting("pdf");
    try {
      await printDocument({ editor, title, settings: pageSettingsRef.current });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not prepare the document for printing");
    } finally {
      setExporting(null);
    }
  }

  useEffect(() => {
    editor?.setOptions({
      editorProps: {
        attributes: {
          class: "tiptap-content",
          "aria-label": "Document body",
          role: "textbox",
          "aria-multiline": "true",
          spellcheck: String(prefs.spellcheck),
        },
      },
    });
  }, [editor, prefs.spellcheck]);

  // Warn before closing the tab with unsaved edits; flush anything pending on unmount.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saver.isDirty()) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      void saver.flush();
    };
  }, [saver]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Ctrl/⌘+P prints the paginated PDF (same layout, headers, footers and page numbers).
  const printRef = useRef(runPrint);
  useEffect(() => {
    printRef.current = runPrint;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void printRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  function commitTitle() {
    const next = title.trim();
    if (!next) {
      setTitle(savedTitle.current);
      return;
    }
    if (next !== title) setTitle(next);
    if (next === savedTitle.current) return;
    savedTitle.current = next;
    saver.schedule({ title: next });
    void saver.flush();
  }

  async function goBack(e: React.MouseEvent) {
    e.preventDefault();
    await saver.flush();
    router.push("/");
    router.refresh();
  }

  async function deleteDocument() {
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      router.push("/");
      router.refresh();
    } catch (err) {
      setDeleting(false);
      window.alert(err instanceof Error ? err.message : "Could not delete document");
    }
  }

  const actions: MenuBarActions = {
    newDocument: () =>
      startCreate(async () => {
        await saver.flush();
        await createDocAction();
      }),
    openDocument: async () => {
      await saver.flush();
      router.push("/");
    },
    rename: () => {
      titleRef.current?.focus();
      titleRef.current?.select();
    },
    makeCopy: async () => {
      await saver.flush();
      try {
        const { document: copy } = await apiFetch<{ document: { id: string } }>(`/api/documents/${doc.id}/copy`, {
          method: "POST",
        });
        router.push(`/docs/${copy.id}`);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Could not copy the document");
      }
    },
    download: (format) => void runExport(format),
    print: () => void runPrint(),
    editRegion,
    openDialog: setDialog,
    openLink: () => setLinkOpen(true),
    toggleFullscreen: () => {
      const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      request.catch(() => setNotice("Full screen isn't available in this browser."));
    },
    notify: setNotice,
  };

  const closeDialog = () => {
    setDialog(null);
    editor?.commands.focus();
  };

  const activeEditor = regionEdit && regionEditor ? regionEditor : editor;

  return (
    <div className="doc-canvas flex min-h-screen min-w-0 flex-col overflow-x-clip bg-[#f8f3f3] dark:bg-[#0c0c0e]">

      <header className="no-print sticky top-0 z-20 border-b border-neutral-200 bg-white dark:border-neutral-800/80 dark:bg-[#111114]">
        <div className="flex items-start gap-2 px-3 pt-2 sm:px-4">
          <Link
            href="/"
            onClick={goBack}
            aria-label="Back to all documents"
            data-tip="All documents"
            className="tip mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-sm font-semibold text-white transition-colors hover:bg-brand-700 dark:bg-neutral-100 dark:text-neutral-900"
          >
            A
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <input
                ref={titleRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setTitle(savedTitle.current);
                    requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
                  }
                }}
                readOnly={!editable}
                maxLength={MAX_TITLE}
                aria-label="Document title"
                size={Math.min(Math.max(title.length, 8), 48)}
                className="min-w-0 truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-lg text-neutral-900 outline-none read-only:cursor-default hover:border-neutral-300 focus:border-brand-500 read-only:hover:border-transparent dark:text-neutral-100 dark:hover:border-neutral-700 dark:focus:border-neutral-500"
              />
              {editable ? (
                <span
                  className="hidden shrink-0 items-center gap-1.5 text-xs text-neutral-500 sm:inline-flex dark:text-neutral-400"
                  role="status"
                  aria-live="polite"
                  title={saveError ?? undefined}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} aria-hidden="true" />
                  {STATUS_TEXT[status]}
                </span>
              ) : null}
            </div>
            {editor ? (
              <MenuBar
                editor={editor}
                editable={editable}
                prefs={prefs}
                updatePrefs={updatePrefs}
                isFullscreen={isFullscreen}
                actions={actions}
              />
            ) : (
              <div className="h-6" />
            )}
          </div>

          <div className="mt-1 flex shrink-0 items-center gap-2">
            {!isOwner ? (
              <span className="hidden rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700 sm:inline-block dark:bg-neutral-800 dark:text-neutral-300">
                {accessLabel(access)} · {doc.owner.name}
              </span>
            ) : null}
            {isOwner ? (
              <>
                <button
                  type="button"
                  onClick={deleteDocument}
                  disabled={deleting}
                  aria-label="Delete document"
                  data-tip="Delete document"
                  className="tip inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  </svg>
                </button>
                <button type="button" onClick={() => setShareOpen(true)} className="btn btn-primary h-9 rounded-full px-4">
                  Share
                  {shares.length > 0 ? (
                    <span className="rounded-full bg-white/20 px-1.5 text-xs tabular-nums dark:bg-neutral-900/15">{shares.length}</span>
                  ) : null}
                </button>
              </>
            ) : null}
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>
          </div>
        </div>

        <div className="px-3 pt-1 pb-2 sm:px-4">
          {editable && activeEditor ? (
            <FormattingToolbar
              key={regionEdit && regionEditor ? "region" : "body"}
              editor={activeEditor}
              zoom={prefs.zoom}
              onZoom={(zoom) => updatePrefs({ zoom })}
              linkOpen={linkOpen}
              onLinkOpenChange={setLinkOpen}
              onOpenImageDialog={() => setDialog("image")}
              onPrint={actions.print}
            />
          ) : !editable ? (
            <p className="rounded-full bg-brand-50 px-4 py-2 text-sm text-brand-700 dark:bg-neutral-900 dark:text-neutral-400">
              You have view-only access to this document.
            </p>
          ) : (
            <div className="h-10 rounded-full bg-[#f4eded] dark:bg-[#1c1c20]" />
          )}
        </div>
      </header>

      {status === "error" ? (
        <div role="alert" className="no-print border-b border-red-200 bg-red-50 px-6 py-2 text-center text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {saveError ?? "Could not save"}. Your edits are kept in this tab.{" "}
          <button type="button" onClick={() => void saver.flush()} className="cursor-pointer font-medium underline">
            Retry now
          </button>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 gap-2 px-2 py-4 sm:px-4">
        {prefs.outline && editor ? (
          <div className="hidden lg:block">
            <Outline editor={editor} onClose={() => updatePrefs({ outline: false })} />
          </div>
        ) : null}

        <main className="min-w-0 flex-1">
          {editor ? (
            <PagedDocument
              editor={editor}
              settings={pageSettings}
              editable={editable}
              paged={prefs.printLayout}
              showRuler={prefs.ruler}
              zoom={prefs.zoom}
              regionEdit={editable ? regionEdit : null}
              onRegionEdit={setRegionEdit}
              onSettingsChange={updatePageSettings}
              onRegionEditorChange={setRegionEditor}
            />
          ) : (
            <div className="mx-auto h-[11in] w-full max-w-[8.5in] rounded-sm border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]" />
          )}
        </main>
      </div>

      {editor && prefs.wordCount ? <WordCountBadge editor={editor} onClick={() => setDialog("wordCount")} /> : null}

      {notice ? (
        <div role="status" className="no-print fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900">
          {notice}
        </div>
      ) : null}

      {exporting ? (
        <div role="status" className="no-print fixed right-4 bottom-4 z-50 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900">
          Preparing {exporting.toUpperCase()}…
        </div>
      ) : null}

      {creating ? (
        <div role="status" className="no-print fixed inset-0 z-50 flex items-center justify-center bg-white/60 text-sm dark:bg-black/50">
          Creating document…
        </div>
      ) : null}

      {editor && dialog === "find" ? <FindReplacePanel editor={editor} onClose={() => setDialog(null)} /> : null}
      {editor && dialog === "wordCount" ? (
        <WordCountDialog
          editor={editor}
          showWhileTyping={prefs.wordCount}
          onToggleShowWhileTyping={(wordCount) => updatePrefs({ wordCount })}
          onClose={closeDialog}
        />
      ) : null}
      {editor && dialog === "specialChars" ? <SpecialCharactersDialog editor={editor} onClose={closeDialog} /> : null}
      {editor && dialog === "image" ? <ImageDialog editor={editor} onClose={closeDialog} /> : null}
      {editor && dialog === "details" ? (
        <DocumentDetailsDialog
          editor={editor}
          onClose={closeDialog}
          details={{
            title,
            owner: isOwner ? `${doc.owner.name} (you)` : doc.owner.name,
            access: accessLabel(access),
            createdAt: doc.createdAt,
            lastSavedAt,
          }}
        />
      ) : null}
      {dialog === "shortcuts" ? <ShortcutsDialog onClose={closeDialog} /> : null}
      {dialog === "pageSetup" ? (
        <PageSetupDialog
          page={toPageSetup(pageSettings)}
          onSave={(p) => updatePageSettings(applyPageSetup(pageSettingsRef.current, p))}
          onClose={closeDialog}
        />
      ) : null}
      {dialog === "pageNumbers" ? (
        <PageNumbersDialog
          value={pageSettings.pageNumbers}
          onSave={(pageNumbers) => {
            updatePrefs({ printLayout: true });
            updatePageSettings({ ...pageSettingsRef.current, pageNumbers });
          }}
          onClose={closeDialog}
        />
      ) : null}
      {dialog === "preferences" ? <PreferencesDialog prefs={prefs} update={updatePrefs} onClose={closeDialog} /> : null}
      {dialog === "help" ? <HelpDialog onClose={closeDialog} /> : null}
      {dialog === "about" ? <AboutDialog onClose={closeDialog} /> : null}

      {isOwner && shareOpen ? (
        <ShareDialog
          documentId={doc.id}
          owner={doc.owner}
          shares={shares}
          users={shareableUsers}
          onChange={setShares}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </div>
  );
}
