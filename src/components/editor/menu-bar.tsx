"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import {
  ArrowUpDown,
  BookOpen,
  CalendarClock,
  ClipboardPaste,
  Columns2,
  Copy,
  Download,
  FilePen,
  FilePlus,
  FileText,
  FolderOpen,
  ImagePlus,
  Info,
  Italic,
  Keyboard,
  Link,
  List,
  Maximize2,
  Omega,
  PanelTop,
  Printer,
  Redo2,
  RemoveFormatting,
  Replace,
  Scissors,
  SeparatorHorizontal,
  Settings2,
  SpellCheck,
  Table,
  TextAlignStart,
  TextCursorInput,
  Type,
  Undo2,
  WholeWord,
  ZoomIn,
  Pilcrow,
  LayoutTemplate,
  FileDigit,
} from "lucide-react";
import { EXPORT_FORMATS, type ExportFormatId } from "@/lib/export/formats";
import { BLOCK_STYLES } from "./extensions/block-format";
import { LINE_SPACINGS, ZOOM_LEVELS } from "./formatting";
import { clearFormatting, insertDateTime, insertTable, setAlign, stepSize, useFormattingState } from "./editor-actions";
import type { DialogName } from "./dialogs";
import { TableGridPicker } from "./pickers";
import { Dropdown, MenuItem, MenuSeparator, SubMenu } from "./ui";
import type { ViewPrefs } from "./view-prefs";

const icon = "h-4 w-4";

export type MenuBarActions = {
  newDocument: () => void;
  openDocument: () => void;
  rename: () => void;
  makeCopy: () => void;
  download: (format: ExportFormatId) => void;
  editRegion: (region: "header" | "footer") => void;
  print: () => void;
  openDialog: (name: DialogName) => void;
  openLink: () => void;
  toggleFullscreen: () => void;
  notify: (message: string) => void;
};

type Props = {
  editor: Editor;
  editable: boolean;
  prefs: ViewPrefs;
  updatePrefs: (patch: Partial<ViewPrefs>) => void;
  isFullscreen: boolean;
  actions: MenuBarActions;
};

const MENUS = ["File", "Edit", "View", "Insert", "Format", "Tools", "Help"] as const;
type MenuName = (typeof MENUS)[number];

const UNSUPPORTED = "Not available";

export function MenuBar({ editor, editable, prefs, updatePrefs, isFullscreen, actions }: Props) {
  const [openMenu, setOpenMenu] = useState<MenuName | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const s = useFormattingState(editor);
  const chain = () => editor.chain().focus();
  const ro = !editable; // read-only: editing actions are disabled

  /** Runs an action and closes the menu. */
  const run = (fn: () => void) => () => {
    setOpenMenu(null);
    fn();
  };

  function clipboard(command: "cut" | "copy") {
    editor.commands.focus();
    if (!document.execCommand(command)) {
      actions.notify(`Use ${command === "cut" ? "Ctrl/⌘+X" : "Ctrl/⌘+C"} to ${command}.`);
    }
  }

  async function paste() {
    editor.commands.focus();
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        if (item.types.includes("text/html")) {
          editor.chain().focus().insertContent(await (await item.getType("text/html")).text()).run();
          return;
        }
      }
      editor.chain().focus().insertContent(await navigator.clipboard.readText()).run();
    } catch {
      actions.notify("The browser blocked clipboard access. Use Ctrl/⌘+V to paste.");
    }
  }

  function onTriggerKeyDown(name: MenuName) {
    return (e: React.KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const i = MENUS.indexOf(name);
      const next = MENUS[(i + (e.key === "ArrowRight" ? 1 : -1) + MENUS.length) % MENUS.length];
      barRef.current?.querySelector<HTMLButtonElement>(`[data-menu="${next}"] button`)?.focus();
      if (openMenu) setOpenMenu(next);
    };
  }

  const content: Record<MenuName, ReactNode> = {
    File: (
      <>
        <MenuItem label="New document" icon={<FilePlus className={icon} />} onSelect={run(actions.newDocument)} />
        <MenuItem label="Open document" icon={<FolderOpen className={icon} />} hint="All documents" onSelect={run(actions.openDocument)} />
        <MenuSeparator />
        <MenuItem label="Rename" icon={<FilePen className={icon} />} disabled={ro} onSelect={run(actions.rename)} />
        <MenuItem label="Make a copy" icon={<Copy className={icon} />} onSelect={run(actions.makeCopy)} />
        <SubMenu label="Download" icon={<Download className={icon} />}>
          {EXPORT_FORMATS.map((f) => (
            <MenuItem key={f.id} label={`${f.label} (.${f.extension})`} onSelect={run(() => actions.download(f.id))} />
          ))}
        </SubMenu>
        <MenuSeparator />
        <MenuItem label="Page setup" icon={<LayoutTemplate className={icon} />} onSelect={run(() => actions.openDialog("pageSetup"))} />
        <MenuItem label="Print" icon={<Printer className={icon} />} shortcut="Mod+P" onSelect={run(actions.print)} />
        <MenuItem label="Details" icon={<Info className={icon} />} onSelect={run(() => actions.openDialog("details"))} />
      </>
    ),
    Edit: (
      <>
        <MenuItem label="Undo" icon={<Undo2 className={icon} />} shortcut="Mod+Z" disabled={ro || !s.canUndo} onSelect={run(() => chain().undo().run())} />
        <MenuItem label="Redo" icon={<Redo2 className={icon} />} shortcut="Mod+Shift+Z" disabled={ro || !s.canRedo} onSelect={run(() => chain().redo().run())} />
        <MenuSeparator />
        <MenuItem label="Cut" icon={<Scissors className={icon} />} shortcut="Mod+X" disabled={ro || s.selectionEmpty} onSelect={run(() => clipboard("cut"))} />
        <MenuItem label="Copy" icon={<Copy className={icon} />} shortcut="Mod+C" disabled={s.selectionEmpty} onSelect={run(() => clipboard("copy"))} />
        <MenuItem label="Paste" icon={<ClipboardPaste className={icon} />} shortcut="Mod+V" disabled={ro} onSelect={run(() => void paste())} />
        <MenuSeparator />
        <MenuItem label="Select all" icon={<TextCursorInput className={icon} />} shortcut="Mod+A" onSelect={run(() => chain().selectAll().run())} />
        <MenuSeparator />
        <MenuItem label="Find and replace" icon={<Replace className={icon} />} shortcut="Mod+H" disabled={ro} onSelect={run(() => actions.openDialog("find"))} />
      </>
    ),
    View: (
      <>
        <MenuItem label="Show print layout" checked={prefs.printLayout} onSelect={run(() => updatePrefs({ printLayout: !prefs.printLayout }))} />
        <MenuItem label="Show ruler" checked={prefs.ruler} onSelect={run(() => updatePrefs({ ruler: !prefs.ruler }))} />
        <MenuItem label="Show outline" checked={prefs.outline} onSelect={run(() => updatePrefs({ outline: !prefs.outline }))} />
        <MenuSeparator />
        <SubMenu label="Zoom" icon={<ZoomIn className={icon} />}>
          {ZOOM_LEVELS.map((z) => (
            <MenuItem key={z} label={`${z}%`} checked={prefs.zoom === z} onSelect={run(() => updatePrefs({ zoom: z }))} />
          ))}
        </SubMenu>
        <MenuItem label={isFullscreen ? "Exit full screen" : "Full screen"} icon={<Maximize2 className={icon} />} onSelect={run(actions.toggleFullscreen)} />
      </>
    ),
    Insert: (
      <>
        <MenuItem label="Image…" icon={<ImagePlus className={icon} />} disabled={ro} onSelect={run(() => actions.openDialog("image"))} />
        <SubMenu label="Table" icon={<Table className={icon} />} disabled={ro}>
          <TableGridPicker onPick={(r, c) => run(() => insertTable(editor, r, c))()} />
        </SubMenu>
        <MenuSeparator />
        <MenuItem label="Link" icon={<Link className={icon} />} shortcut="Mod+K" disabled={ro} onSelect={run(actions.openLink)} />
        <MenuItem label="Horizontal line" icon={<SeparatorHorizontal className={icon} />} disabled={ro} onSelect={run(() => chain().setHorizontalRule().run())} />
        <SubMenu label="Break" icon={<Pilcrow className={icon} />} disabled={ro}>
          <MenuItem label="Page break" shortcut="Mod+Enter" onSelect={run(() => chain().setPageBreak().run())} />
        </SubMenu>
        <SubMenu label="Headers & footers" icon={<PanelTop className={icon} />} disabled={ro}>
          <MenuItem label="Header" onSelect={run(() => actions.editRegion("header"))} />
          <MenuItem label="Footer" onSelect={run(() => actions.editRegion("footer"))} />
        </SubMenu>
        <MenuItem label="Page numbers…" icon={<FileDigit className={icon} />} disabled={ro} onSelect={run(() => actions.openDialog("pageNumbers"))} />
        <MenuSeparator />
        <MenuItem label="Special characters" icon={<Omega className={icon} />} disabled={ro} onSelect={run(() => actions.openDialog("specialChars"))} />
        <SubMenu label="Date & time" icon={<CalendarClock className={icon} />} disabled={ro}>
          <MenuItem label="Date" onSelect={run(() => insertDateTime(editor, "date"))} />
          <MenuItem label="Time" onSelect={run(() => insertDateTime(editor, "time"))} />
          <MenuItem label="Date and time" onSelect={run(() => insertDateTime(editor, "datetime"))} />
        </SubMenu>
      </>
    ),
    Format: (
      <>
        <SubMenu label="Text" icon={<Type className={icon} />} disabled={ro}>
          <MenuItem label="Bold" checked={s.bold} shortcut="Mod+B" onSelect={run(() => chain().toggleBold().run())} />
          <MenuItem label="Italic" checked={s.italic} shortcut="Mod+I" onSelect={run(() => chain().toggleItalic().run())} />
          <MenuItem label="Underline" checked={s.underline} shortcut="Mod+U" onSelect={run(() => chain().toggleUnderline().run())} />
          <MenuItem label="Strikethrough" checked={s.strike} shortcut="Mod+Shift+S" onSelect={run(() => chain().toggleStrike().run())} />
          <MenuItem label="Superscript" checked={s.superscript} shortcut="Mod+." onSelect={run(() => chain().toggleSuperscript().run())} />
          <MenuItem label="Subscript" checked={s.subscript} shortcut="Mod+," onSelect={run(() => chain().toggleSubscript().run())} />
          <MenuSeparator />
          <MenuItem label="Increase font size" shortcut="Mod+Shift+." onSelect={run(() => stepSize(editor, 1))} />
          <MenuItem label="Decrease font size" shortcut="Mod+Shift+," onSelect={run(() => stepSize(editor, -1))} />
        </SubMenu>
        <SubMenu label="Paragraph styles" icon={<Italic className={icon} />} disabled={ro}>
          {BLOCK_STYLES.map((b) => (
            <MenuItem key={b.value} label={b.label} checked={s.blockStyle === b.value} onSelect={run(() => chain().setBlockStyle(b.value).run())} />
          ))}
        </SubMenu>
        <SubMenu label="Align & indent" icon={<TextAlignStart className={icon} />} disabled={ro}>
          <MenuItem label="Left" checked={s.align === "left"} shortcut="Mod+Shift+L" onSelect={run(() => setAlign(editor, "left"))} />
          <MenuItem label="Center" checked={s.align === "center"} shortcut="Mod+Shift+E" onSelect={run(() => setAlign(editor, "center"))} />
          <MenuItem label="Right" checked={s.align === "right"} shortcut="Mod+Shift+R" onSelect={run(() => setAlign(editor, "right"))} />
          <MenuItem label="Justified" checked={s.align === "justify"} shortcut="Mod+Shift+J" onSelect={run(() => setAlign(editor, "justify"))} />
          <MenuSeparator />
          <MenuItem label="Increase indent" disabled={!s.canIndent} onSelect={run(() => chain().indent().run())} />
          <MenuItem label="Decrease indent" disabled={!s.canOutdent} onSelect={run(() => chain().outdent().run())} />
        </SubMenu>
        <SubMenu label="Line & paragraph spacing" icon={<ArrowUpDown className={icon} />} disabled={ro}>
          {LINE_SPACINGS.map((l) => (
            <MenuItem key={l.label} label={l.label} checked={s.lineHeight === l.value} onSelect={run(() => chain().setLineHeight(l.value).run())} />
          ))}
        </SubMenu>
        <SubMenu label="Bullets & numbering" icon={<List className={icon} />} disabled={ro}>
          <MenuItem label="Bulleted list" checked={s.bulletList} shortcut="Mod+Shift+8" onSelect={run(() => chain().toggleBulletList().run())} />
          <MenuItem label="Numbered list" checked={s.orderedList} shortcut="Mod+Shift+7" onSelect={run(() => chain().toggleOrderedList().run())} />
          <MenuItem label="Checklist" checked={s.taskList} shortcut="Mod+Shift+9" onSelect={run(() => chain().toggleTaskList().run())} />
        </SubMenu>
        <SubMenu label="Table" icon={<Table className={icon} />} disabled={ro || !s.inTable}>
          <MenuItem label="Insert row above" onSelect={run(() => chain().addRowBefore().run())} />
          <MenuItem label="Insert row below" onSelect={run(() => chain().addRowAfter().run())} />
          <MenuItem label="Insert column left" onSelect={run(() => chain().addColumnBefore().run())} />
          <MenuItem label="Insert column right" onSelect={run(() => chain().addColumnAfter().run())} />
          <MenuSeparator />
          <MenuItem label="Delete row" onSelect={run(() => chain().deleteRow().run())} />
          <MenuItem label="Delete column" onSelect={run(() => chain().deleteColumn().run())} />
          <MenuItem label="Delete table" onSelect={run(() => chain().deleteTable().run())} />
          <MenuSeparator />
          <MenuItem label="Toggle header row" onSelect={run(() => chain().toggleHeaderRow().run())} />
          <MenuItem label="Merge or split cells" onSelect={run(() => chain().mergeOrSplit().run())} />
        </SubMenu>
        <MenuItem label="Columns" icon={<Columns2 className={icon} />} disabled hint={UNSUPPORTED} onSelect={() => {}} />
        <MenuSeparator />
        <MenuItem label="Clear formatting" icon={<RemoveFormatting className={icon} />} shortcut="Mod+\" disabled={ro} onSelect={run(() => clearFormatting(editor))} />
      </>
    ),
    Tools: (
      <>
        <MenuItem label="Word count" icon={<WholeWord className={icon} />} shortcut="Mod+Shift+C" onSelect={run(() => actions.openDialog("wordCount"))} />
        <MenuItem
          label="Spell check"
          icon={<SpellCheck className={icon} />}
          checked={prefs.spellcheck}
          hint="Uses your browser's spell checker; grammar checking isn't available"
          onSelect={run(() => updatePrefs({ spellcheck: !prefs.spellcheck }))}
        />
        <MenuSeparator />
        <MenuItem label="Preferences" icon={<Settings2 className={icon} />} onSelect={run(() => actions.openDialog("preferences"))} />
      </>
    ),
    Help: (
      <>
        <MenuItem label="Help" icon={<BookOpen className={icon} />} onSelect={run(() => actions.openDialog("help"))} />
        <MenuItem label="Keyboard shortcuts" icon={<Keyboard className={icon} />} shortcut="Mod+/" onSelect={run(() => actions.openDialog("shortcuts"))} />
        <MenuSeparator />
        <MenuItem label="About" icon={<FileText className={icon} />} onSelect={run(() => actions.openDialog("about"))} />
      </>
    ),
  };

  return (
    <div ref={barRef} role="menubar" aria-label="Document menu" className="flex items-center overflow-x-auto text-sm">
      {MENUS.map((name) => (
        <div key={name} data-menu={name}>
          <Dropdown
            label={name}
            button={name}
            showChevron={false}
            tooltip={false}
            open={openMenu === name}
            onOpenChange={(o) => setOpenMenu(o ? name : null)}
            onTriggerMouseEnter={() => {
              if (openMenu && openMenu !== name) setOpenMenu(name);
            }}
            onTriggerKeyDown={onTriggerKeyDown(name)}
            buttonClassName="h-6 px-2 text-[13px]"
            panelClassName="min-w-64"
          >
            {() => content[name]}
          </Dropdown>
        </div>
      ))}
    </div>
  );
}
