"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronRight } from "lucide-react";

/** Keep the editor focused (and its selection visible) when clicking chrome controls. */
export const keepEditorFocus = (e: React.MouseEvent) => e.preventDefault();

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
/** "Mod+Shift+7" -> "⌘⇧7" on Mac, "Ctrl+Shift+7" elsewhere. */
export function formatShortcut(keys: string) {
  if (isMac) {
    return keys.replace(/Mod\+/g, "⌘").replace(/Shift\+/g, "⇧").replace(/Alt\+/g, "⌥");
  }
  return keys.replace(/Mod/g, "Ctrl");
}

/* ------------------------------------------------------------------ Toolbar button */

type ToolbarButtonProps = {
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
};

export function ToolbarButton({ label, shortcut, active, disabled, onClick, children, className = "" }: ToolbarButtonProps) {
  const tip = shortcut ? `${label} (${formatShortcut(shortcut)})` : label;
  return (
    <button
      type="button"
      onMouseDown={keepEditorFocus}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      data-tip={tip}
      className={`tip inline-flex h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center rounded px-1 text-neutral-700 transition-colors hover:bg-neutral-200/70 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-brand-100 aria-pressed:text-brand-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:aria-pressed:bg-neutral-700 dark:aria-pressed:text-white ${className}`}
    >
      {children}
    </button>
  );
}

export function ToolbarDivider({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`mx-1 h-5 w-px shrink-0 bg-neutral-300 dark:bg-neutral-700 ${className}`} />;
}

/* ------------------------------------------------------------------ Dropdown / popover */

type DropdownProps = {
  /** Accessible name and tooltip of the trigger. */
  label: string;
  /** Visible trigger content. */
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  kind?: "menu" | "dialog";
  showChevron?: boolean;
  tooltip?: boolean;
  disabled?: boolean;
  buttonClassName?: string;
  panelClassName?: string;
  /** Trigger hovering/keys from a menu bar. */
  onTriggerMouseEnter?: () => void;
  onTriggerKeyDown?: (e: React.KeyboardEvent) => void;
};

/**
 * Button + floating panel. The panel is portalled to <body> with fixed positioning,
 * so it is never clipped by the sticky (blurred) header or an overflow container.
 */
export function Dropdown({
  label,
  button,
  children,
  open: controlledOpen,
  onOpenChange,
  align = "start",
  kind = "menu",
  showChevron = true,
  tooltip = true,
  disabled,
  buttonClassName = "",
  panelClassName = "",
  onTriggerMouseEnter,
  onTriggerKeyDown,
}: DropdownProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);

  // Position next to the trigger, kept inside the viewport.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!open || !trigger || !panel) return;
    const r = trigger.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    let left = align === "end" ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = r.bottom + 4;
    if (top + height > window.innerHeight - 8 && r.top - height - 4 > 8) top = r.top - height - 4;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.visibility = "visible";
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const hadFocus = panelRef.current?.contains(document.activeElement);
      close();
      if (hadFocus) triggerRef.current?.focus();
    };
    const onResize = () => close();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close]);

  function onKeyDown(e: React.KeyboardEvent) {
    onTriggerKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => focusItem(panelRef.current, 0));
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onMouseDown={keepEditorFocus}
        onClick={() => setOpen(!open)}
        onMouseEnter={onTriggerMouseEnter}
        onKeyDown={onKeyDown}
        aria-label={label}
        aria-haspopup={kind}
        aria-expanded={open}
        data-tip={tooltip && !open ? label : undefined}
        className={`${tooltip ? "tip" : ""} inline-flex h-7 shrink-0 cursor-pointer items-center gap-0.5 rounded px-1.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-200/70 disabled:cursor-default disabled:opacity-40 aria-expanded:bg-brand-100 aria-expanded:text-brand-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:aria-expanded:bg-neutral-700 dark:aria-expanded:text-white ${buttonClassName}`}
      >
        {button}
        {showChevron ? <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" /> : null}
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              role={kind === "menu" ? "menu" : "dialog"}
              aria-label={label}
              onKeyDown={kind === "menu" ? onMenuKeyDown : undefined}
              style={{ position: "fixed", top: 0, left: 0, visibility: "hidden" }}
              className={`z-50 rounded-lg border border-neutral-200 bg-white py-1.5 text-sm text-neutral-800 shadow-lg shadow-black/10 dark:border-neutral-700 dark:bg-[#1c1c20] dark:text-neutral-100 ${panelClassName}`}
            >
              {children(close)}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function menuItems(panel: HTMLElement | null) {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(":scope > [role=menuitem], :scope > div > [role=menuitem], :scope > [data-submenu] > [role=menuitem]")).filter(
    (el) => el.getAttribute("aria-disabled") !== "true",
  );
}

function focusItem(panel: HTMLElement | null, index: number) {
  const items = menuItems(panel);
  items[(index + items.length) % items.length]?.focus();
}

function onMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const panel = (e.target as HTMLElement).closest<HTMLElement>("[role=menu]");
  const items = menuItems(panel);
  const current = items.indexOf(document.activeElement as HTMLElement);
  focusItem(panel, current + (e.key === "ArrowDown" ? 1 : -1));
}

/* ------------------------------------------------------------------ Menu items */

type MenuItemProps = {
  label: ReactNode;
  icon?: ReactNode;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  hint?: string;
  onSelect: () => void;
  className?: string;
};

export function MenuItem({ label, icon, shortcut, checked, disabled, hint, onSelect, className = "" }: MenuItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      aria-disabled={disabled}
      tabIndex={-1}
      title={hint}
      onMouseDown={keepEditorFocus}
      onClick={() => {
        if (!disabled) onSelect();
      }}
      className={`flex w-full cursor-pointer items-center gap-3 px-3 py-1.5 text-left outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 aria-disabled:cursor-default aria-disabled:opacity-45 aria-disabled:hover:bg-transparent dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800 ${className}`}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-neutral-600 dark:text-neutral-300" aria-hidden="true">
        {checked ? <Check className="h-4 w-4" /> : icon}
      </span>
      <span className="flex-1 truncate">{label}</span>
      {hint && disabled ? <span className="text-xs text-neutral-400">{hint}</span> : null}
      {shortcut ? <span className="pl-4 text-xs text-neutral-500 dark:text-neutral-400">{formatShortcut(shortcut)}</span> : null}
    </button>
  );
}

export function MenuSeparator({ className = "" }: { className?: string }) {
  return <div role="separator" className={`my-1.5 h-px bg-neutral-200 dark:bg-neutral-700 ${className}`} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-3 pt-1.5 pb-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">{children}</div>;
}

/** Item that opens a nested menu to the right on hover, click or ArrowRight. */
export function SubMenu({
  label,
  icon,
  disabled,
  children,
  className = "",
}: {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState(false);

  function show() {
    if (disabled) return;
    const host = panelRef.current?.parentElement;
    if (host) setFlip(host.getBoundingClientRect().right + 260 > window.innerWidth);
    setOpen(true);
  }

  return (
    <div data-submenu className={`relative ${className}`} onMouseEnter={show} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled}
        tabIndex={-1}
        onMouseDown={keepEditorFocus}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "Enter") {
            e.preventDefault();
            show();
            requestAnimationFrame(() => focusItem(panelRef.current, 0));
          }
        }}
        className="flex w-full cursor-pointer items-center gap-3 px-3 py-1.5 text-left outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 aria-disabled:cursor-default aria-disabled:opacity-45 aria-expanded:bg-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800 dark:aria-expanded:bg-neutral-800"
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-neutral-600 dark:text-neutral-300" aria-hidden="true">
          {icon}
        </span>
        <span className="flex-1 truncate">{label}</span>
        <ChevronRight className="h-4 w-4 text-neutral-500" aria-hidden="true" />
      </button>
      <div
        ref={panelRef}
        role="menu"
        aria-label={label}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            (panelRef.current?.previousElementSibling as HTMLElement | null)?.focus();
            return;
          }
          onMenuKeyDown(e);
        }}
        className={`absolute top-0 z-10 min-w-52 rounded-lg border border-neutral-200 bg-white py-1.5 shadow-lg shadow-black/10 dark:border-neutral-700 dark:bg-[#1c1c20] ${
          flip ? "right-full mr-0.5" : "left-full ml-0.5"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Modal */

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
};

/** Native <dialog> modal: focus trap, Escape and backdrop click to close. */
export function Modal({ title, onClose, children, footer, size = "md" }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    // No close() in cleanup: it fires onClose, which would unmount the dialog on StrictMode re-runs.
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const width = size === "sm" ? "max-w-sm" : size === "lg" ? "max-w-2xl" : "max-w-md";

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close();
      }}
      aria-label={title}
      className={`m-auto w-[calc(100%-2rem)] ${width} overflow-hidden rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl shadow-black/10 backdrop:bg-neutral-950/40 dark:border-neutral-800 dark:bg-[#141417] dark:text-neutral-100`}
    >
      <header className="flex items-center justify-between gap-4 px-6 pt-5">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="-mr-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-neutral-500 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ×
          </span>
        </button>
      </header>
      <div className="max-h-[70vh] overflow-y-auto px-6 pt-4 pb-5 text-sm">{children}</div>
      {footer ? (
        <footer className="flex justify-end gap-2 border-t border-neutral-100 bg-neutral-50/60 px-6 py-3 dark:border-neutral-800 dark:bg-neutral-900/40">
          {footer}
        </footer>
      ) : null}
    </dialog>
  );
}

/** Closes the nearest <dialog> (for footer buttons). */
export function closeDialog(e: React.MouseEvent) {
  (e.currentTarget as HTMLElement).closest("dialog")?.close();
}
