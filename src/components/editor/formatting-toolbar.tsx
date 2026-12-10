"use client";

import type { Editor } from "@tiptap/react";
import {
  Baseline,
  EllipsisVertical,
  Highlighter,
  ImagePlus,
  Italic,
  Link,
  List,
  ListChecks,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Minus,
  Plus,
  Printer,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  ArrowUpDown,
  Underline,
  Undo2,
} from "lucide-react";
import { BLOCK_STYLES, type BlockStyle } from "./extensions/block-format";
import { FONTS, FONT_SIZES, LINE_SPACINGS, ZOOM_LEVELS, clampFontSize } from "./formatting";
import {
  applyLink,
  clearFormatting,
  insertImage,
  insertTable,
  removeLink,
  setAlign,
  setFontSize,
  stepSize,
  useFormattingState,
  type TextAlignValue,
} from "./editor-actions";
import { ColorPicker, ImageForm, LinkForm, TableGridPicker } from "./pickers";
import { Dropdown, MenuItem, MenuSeparator, SubMenu, ToolbarButton, ToolbarDivider } from "./ui";

const icon = "h-4 w-4";

const ALIGNMENTS: { value: TextAlignValue; label: string; shortcut: string; Icon: typeof TextAlignStart }[] = [
  { value: "left", label: "Left align", shortcut: "Mod+Shift+L", Icon: TextAlignStart },
  { value: "center", label: "Center align", shortcut: "Mod+Shift+E", Icon: TextAlignCenter },
  { value: "right", label: "Right align", shortcut: "Mod+Shift+R", Icon: TextAlignEnd },
  { value: "justify", label: "Justify", shortcut: "Mod+Shift+J", Icon: TextAlignJustify },
];

/** Preview styling for each paragraph style in the dropdown. */
const STYLE_PREVIEW: Record<BlockStyle, string> = {
  normal: "text-sm",
  title: "text-2xl",
  subtitle: "text-base text-neutral-500",
  h1: "text-xl",
  h2: "text-lg",
  h3: "text-base font-semibold",
  h4: "text-sm font-semibold",
  h5: "text-sm font-semibold text-neutral-600",
  h6: "text-sm italic text-neutral-600",
};

// Groups hidden on narrower screens move into the overflow (⋮) menu.
const TIER2 = "hidden lg:flex";
const TIER3 = "hidden xl:flex";

type Props = {
  editor: Editor;
  zoom: number;
  onZoom: (zoom: number) => void;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
  onOpenImageDialog: () => void;
  onPrint: () => void;
};

export function FormattingToolbar({ editor, zoom, onZoom, linkOpen, onLinkOpenChange, onOpenImageDialog, onPrint }: Props) {
  const s = useFormattingState(editor);
  const chain = () => editor.chain().focus();
  const currentAlign = ALIGNMENTS.find((a) => a.value === s.align) ?? ALIGNMENTS[0];
  const styleLabel = BLOCK_STYLES.find((b) => b.value === s.blockStyle)?.label ?? "Normal text";

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="no-scrollbar flex h-10 min-w-0 items-center gap-0.5 rounded-full bg-[#f4eded] px-2.5 max-lg:overflow-x-auto dark:bg-[#1c1c20]"
    >
      {/* History */}
      <ToolbarButton label="Undo" shortcut="Mod+Z" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Redo" shortcut="Mod+Shift+Z" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Print" shortcut="Mod+P" onClick={onPrint} className={TIER3}>
        <Printer className={icon} />
      </ToolbarButton>

      {/* Zoom */}
      <div className={`${TIER2} items-center`}>
        <Dropdown label="Zoom" button={<span className="w-9 text-left tabular-nums">{zoom}%</span>} panelClassName="min-w-28">
          {(close) =>
            ZOOM_LEVELS.map((z) => (
              <MenuItem key={z} label={`${z}%`} checked={z === zoom} onSelect={() => (onZoom(z), close())} />
            ))
          }
        </Dropdown>
      </div>
      <ToolbarDivider />

      {/* Paragraph style */}
      <Dropdown label="Styles" button={<span className="w-24 truncate text-left">{styleLabel}</span>} panelClassName="min-w-64">
        {(close) =>
          BLOCK_STYLES.map((b) => (
            <MenuItem
              key={b.value}
              checked={b.value === s.blockStyle}
              label={<span className={STYLE_PREVIEW[b.value]}>{b.label}</span>}
              shortcut={b.value === "normal" ? "Mod+Alt+0" : b.value.startsWith("h") ? `Mod+Alt+${b.value[1]}` : undefined}
              onSelect={() => {
                chain().setBlockStyle(b.value).run();
                close();
              }}
            />
          ))
        }
      </Dropdown>
      <ToolbarDivider />

      {/* Font family */}
      <div className={`${TIER2} items-center`}>
        <Dropdown label="Font" button={<span className="w-24 truncate text-left">{s.fontLabel}</span>} panelClassName="min-w-52">
          {(close) =>
            FONTS.map((f) => (
              <MenuItem
                key={f.label}
                checked={f.label === s.fontLabel}
                label={<span style={{ fontFamily: f.value }}>{f.label}</span>}
                onSelect={() => {
                  chain().setFontFamily(f.value).run();
                  close();
                }}
              />
            ))
          }
        </Dropdown>
        <ToolbarDivider />
      </div>

      {/* Font size */}
      <ToolbarButton label="Decrease font size" shortcut="Mod+Shift+," onClick={() => stepSize(editor, -1)}>
        <Minus className={icon} />
      </ToolbarButton>
      <FontSizeInput key={s.fontSize} editor={editor} size={s.fontSize} />
      <ToolbarButton label="Increase font size" shortcut="Mod+Shift+." onClick={() => stepSize(editor, 1)}>
        <Plus className={icon} />
      </ToolbarButton>
      <ToolbarDivider />

      {/* Text formatting */}
      <ToolbarButton label="Bold" shortcut="Mod+B" active={s.bold} onClick={() => chain().toggleBold().run()}>
        <span className="w-4 text-[15px] font-bold">B</span>
      </ToolbarButton>
      <ToolbarButton label="Italic" shortcut="Mod+I" active={s.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Underline" shortcut="Mod+U" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
        <Underline className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Strikethrough" shortcut="Mod+Shift+S" active={s.strike} onClick={() => chain().toggleStrike().run()} className={TIER3}>
        <Strikethrough className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Superscript" shortcut="Mod+." active={s.superscript} onClick={() => chain().toggleSuperscript().run()} className={TIER3}>
        <Superscript className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Subscript" shortcut="Mod+," active={s.subscript} onClick={() => chain().toggleSubscript().run()} className={TIER3}>
        <Subscript className={icon} />
      </ToolbarButton>
      <Dropdown
        label="Text color"
        kind="dialog"
        showChevron={false}
        button={<ColorSwatchIcon color={s.color ?? "#000000"} Icon={Baseline} />}
      >
        {(close) => (
          <ColorPicker
            value={s.color}
            resetLabel="Default color"
            onPick={(c) => {
              if (c) chain().setColor(c).run();
              else chain().unsetColor().run();
              close();
            }}
          />
        )}
      </Dropdown>
      <div className={`${TIER2} items-center`}>
        <Dropdown
          label="Highlight color"
          kind="dialog"
          showChevron={false}
          button={<ColorSwatchIcon color={s.highlight ?? "transparent"} Icon={Highlighter} />}
        >
          {(close) => (
            <ColorPicker
              value={s.highlight}
              resetLabel="None"
              onPick={(c) => {
                if (c) chain().setHighlight({ color: c }).run();
                else chain().unsetHighlight().run();
                close();
              }}
            />
          )}
        </Dropdown>
      </div>
      <ToolbarDivider />

      {/* Insert */}
      <Dropdown
        label="Insert link (Ctrl/⌘+K)"
        kind="dialog"
        showChevron={false}
        open={linkOpen}
        onOpenChange={onLinkOpenChange}
        buttonClassName={s.link ? "bg-brand-100 text-brand-700 dark:bg-neutral-700 dark:text-white" : ""}
        button={<Link className={icon} />}
      >
        {(close) => (
          <LinkForm
            initialUrl={s.linkHref}
            initialText=""
            needsText={s.selectionEmpty && !s.link}
            hasLink={s.link}
            onApply={(url, text) => {
              applyLink(editor, url, text);
              close();
            }}
            onRemove={() => {
              removeLink(editor);
              close();
            }}
          />
        )}
      </Dropdown>
      <div className={`${TIER2} items-center`}>
        <Dropdown label="Insert image" kind="dialog" showChevron={false} button={<ImagePlus className={icon} />}>
          {(close) => (
            <ImageForm
              onInsert={(src, alt) => {
                insertImage(editor, src, alt);
                close();
              }}
            />
          )}
        </Dropdown>
        <Dropdown label="Insert table" kind="dialog" showChevron={false} button={<Table className={icon} />}>
          {(close) => (
            <TableGridPicker
              onPick={(r, c) => {
                insertTable(editor, r, c);
                close();
              }}
            />
          )}
        </Dropdown>
      </div>
      <ToolbarDivider />

      {/* Paragraph */}
      <div className={`${TIER2} items-center`}>
        <Dropdown label="Align" showChevron button={<currentAlign.Icon className={icon} />} panelClassName="flex gap-0.5 px-1.5 py-1.5">
          {(close) =>
            ALIGNMENTS.map((a) => (
              <ToolbarButton
                key={a.value}
                label={a.label}
                shortcut={a.shortcut}
                active={s.align === a.value}
                onClick={() => {
                  setAlign(editor, a.value);
                  close();
                }}
              >
                <a.Icon className={icon} />
              </ToolbarButton>
            ))
          }
        </Dropdown>
        <Dropdown label="Line & paragraph spacing" showChevron={false} button={<ArrowUpDown className={icon} />} panelClassName="min-w-44">
          {(close) =>
            LINE_SPACINGS.map((l) => (
              <MenuItem
                key={l.label}
                label={l.label}
                checked={l.value === s.lineHeight}
                onSelect={() => {
                  chain().setLineHeight(l.value).run();
                  close();
                }}
              />
            ))
          }
        </Dropdown>
        <ToolbarButton label="Checklist" shortcut="Mod+Shift+9" active={s.taskList} onClick={() => chain().toggleTaskList().run()}>
          <ListChecks className={icon} />
        </ToolbarButton>
      </div>
      <ToolbarButton label="Bulleted list" shortcut="Mod+Shift+8" active={s.bulletList} onClick={() => chain().toggleBulletList().run()}>
        <List className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Numbered list" shortcut="Mod+Shift+7" active={s.orderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Decrease indent" shortcut="Shift+Tab" disabled={!s.canOutdent} onClick={() => chain().outdent().run()} className={TIER3}>
        <ListIndentDecrease className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Increase indent" shortcut="Tab" disabled={!s.canIndent} onClick={() => chain().indent().run()} className={TIER3}>
        <ListIndentIncrease className={icon} />
      </ToolbarButton>
      <ToolbarButton label="Clear formatting" shortcut="Mod+\" onClick={() => clearFormatting(editor)} className={TIER3}>
        <RemoveFormatting className={icon} />
      </ToolbarButton>

      {/* Overflow for narrow screens */}
      <div className="ml-auto flex items-center xl:hidden">
        <Dropdown label="More formatting" showChevron={false} align="end" button={<EllipsisVertical className={icon} />} panelClassName="min-w-56">
          {(close) => (
            <>
              <MenuItem label="Print" icon={<Printer className={icon} />} shortcut="Mod+P" onSelect={() => (close(), onPrint())} />
              <SubMenu label="Zoom" className="lg:hidden">
                {ZOOM_LEVELS.map((z) => (
                  <MenuItem key={z} label={`${z}%`} checked={z === zoom} onSelect={() => (onZoom(z), close())} />
                ))}
              </SubMenu>
              <SubMenu label="Font" className="lg:hidden">
                {FONTS.map((f) => (
                  <MenuItem
                    key={f.label}
                    checked={f.label === s.fontLabel}
                    label={<span style={{ fontFamily: f.value }}>{f.label}</span>}
                    onSelect={() => (chain().setFontFamily(f.value).run(), close())}
                  />
                ))}
              </SubMenu>
              <MenuSeparator />
              <MenuItem label="Strikethrough" icon={<Strikethrough className={icon} />} checked={s.strike || undefined} onSelect={() => (chain().toggleStrike().run(), close())} />
              <MenuItem label="Superscript" icon={<Superscript className={icon} />} checked={s.superscript || undefined} onSelect={() => (chain().toggleSuperscript().run(), close())} />
              <MenuItem label="Subscript" icon={<Subscript className={icon} />} checked={s.subscript || undefined} onSelect={() => (chain().toggleSubscript().run(), close())} />
              <SubMenu label="Highlight color" icon={<Highlighter className={icon} />} className="lg:hidden">
                <ColorPicker
                  value={s.highlight}
                  resetLabel="None"
                  onPick={(c) => {
                    if (c) chain().setHighlight({ color: c }).run();
                    else chain().unsetHighlight().run();
                    close();
                  }}
                />
              </SubMenu>
              <MenuSeparator />
              <MenuItem label="Image…" icon={<ImagePlus className={icon} />} className="lg:hidden" onSelect={() => (close(), onOpenImageDialog())} />
              <SubMenu label="Table" icon={<Table className={icon} />} className="lg:hidden">
                <TableGridPicker onPick={(r, c) => (insertTable(editor, r, c), close())} />
              </SubMenu>
              <SubMenu label="Align" icon={<currentAlign.Icon className={icon} />} className="lg:hidden">
                {ALIGNMENTS.map((a) => (
                  <MenuItem key={a.value} label={a.label} shortcut={a.shortcut} checked={s.align === a.value} onSelect={() => (setAlign(editor, a.value), close())} />
                ))}
              </SubMenu>
              <SubMenu label="Line spacing" icon={<ArrowUpDown className={icon} />} className="lg:hidden">
                {LINE_SPACINGS.map((l) => (
                  <MenuItem key={l.label} label={l.label} checked={l.value === s.lineHeight} onSelect={() => (chain().setLineHeight(l.value).run(), close())} />
                ))}
              </SubMenu>
              <MenuItem label="Checklist" icon={<ListChecks className={icon} />} className="lg:hidden" onSelect={() => (chain().toggleTaskList().run(), close())} />
              <MenuItem label="Decrease indent" icon={<ListIndentDecrease className={icon} />} disabled={!s.canOutdent} onSelect={() => (chain().outdent().run(), close())} />
              <MenuItem label="Increase indent" icon={<ListIndentIncrease className={icon} />} disabled={!s.canIndent} onSelect={() => (chain().indent().run(), close())} />
              <MenuItem label="Clear formatting" icon={<RemoveFormatting className={icon} />} shortcut="Mod+\" onSelect={() => (clearFormatting(editor), close())} />
            </>
          )}
        </Dropdown>
      </div>
    </div>
  );
}

function ColorSwatchIcon({ color, Icon }: { color: string; Icon: typeof Baseline }) {
  return (
    <span className="flex w-5 flex-col items-center">
      <Icon className="h-4 w-4" />
      <span
        className="-mt-0.5 h-[3px] w-4 rounded-sm border border-black/10 dark:border-white/20"
        style={{ backgroundColor: color }}
      />
    </span>
  );
}

/** Editable size box with a preset list, like Google Docs. */
function FontSizeInput({ editor, size }: { editor: Editor; size: number }) {
  function commit(input: HTMLInputElement) {
    const value = Number.parseFloat(input.value);
    if (Number.isFinite(value) && value > 0) setFontSize(editor, clampFontSize(value));
    else input.value = String(size);
  }

  return (
    <div className="flex items-center">
      <input
        defaultValue={size}
        aria-label="Font size"
        inputMode="decimal"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(e.currentTarget);
          }
          if (e.key === "Escape") {
            e.currentTarget.value = String(size);
            editor.commands.focus();
          }
        }}
        onBlur={(e) => {
          if (e.currentTarget.value !== String(size)) commit(e.currentTarget);
        }}
        className="h-7 w-9 rounded border border-neutral-300 bg-white text-center text-sm tabular-nums text-neutral-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:ring-neutral-700"
      />
      <Dropdown label="Font size presets" showChevron button={null} buttonClassName="w-4 px-0" panelClassName="max-h-80 min-w-20 overflow-y-auto">
        {(close) =>
          FONT_SIZES.map((n) => (
            <MenuItem
              key={n}
              label={String(n)}
              checked={n === size}
              onSelect={() => {
                setFontSize(editor, n);
                close();
              }}
            />
          ))
        }
      </Dropdown>
    </div>
  );
}
