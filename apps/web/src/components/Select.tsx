import { Check } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { leaveRef } from "../lib/motion.ts";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  checks?: boolean;
}

const EDGE = 8;
const GAP = 4;
const MENU_MAX = 280;

export const Select = ({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose",
  disabled = false,
  triggerContent,
  className = "",
  picked,
  modes,
}: {
  label: ReactNode;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  triggerContent?: ReactNode;
  className?: string;
  picked?: string[] | undefined;
  modes?: ReactNode;
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement | null>(null);
  const attachPopover = useCallback((el: HTMLDivElement | null) => {
    popover.current = el;
    return leaveRef(el);
  }, []);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((o) => o.value === value);

  const pressed = (o: SelectOption) => {
    const on = picked ? picked.includes(o.value) : o.value === value;
    return o.checks ? { role: "checkbox", "aria-checked": on } : { "aria-pressed": on };
  };

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    const menu = popover.current;
    const button = trigger.current;
    if (!open || !menu || !button) return;
    const place = () => {
      const at = button.getBoundingClientRect();
      const below = window.innerHeight - at.bottom - EDGE;
      const above = at.top - EDGE;
      const flip = below < Math.min(menu.scrollHeight, MENU_MAX) && above > below;
      const room = Math.min(MENU_MAX, flip ? above : below);
      menu.style.position = "fixed";
      menu.style.left = `${at.left}px`;
      menu.style.minWidth = `${at.width}px`;
      menu.style.maxHeight = `${room}px`;
      menu.style.top = flip
        ? `${at.top - GAP - Math.min(menu.scrollHeight, room)}px`
        : `${at.bottom + GAP}px`;
    };
    place();
    const leave = (e: Event) => {
      if (!menu.contains(e.target as Node)) place();
    };
    window.addEventListener("scroll", leave, true);
    window.addEventListener("resize", place);
    // A drawer sliding in has a transform, so a fixed menu opened mid-slide is placed against the
    // drawer. Place it again when any animation ends.
    window.addEventListener("animationend", leave, true);
    return () => {
      window.removeEventListener("scroll", leave, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("animationend", leave, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    const target =
      root.current?.querySelector<HTMLElement>(
        '.menu-option:is([aria-pressed="true"], [aria-checked="true"])',
      ) ?? root.current?.querySelector<HTMLElement>(".menu-option");
    target?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      close(true);
      return;
    }
    const buttons = [
      ...(root.current?.querySelectorAll<HTMLElement>(".menu-mode, .menu-option:not(:disabled)") ??
        []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      buttons[
        Math.max(0, Math.min(buttons.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))
      ]?.focus();
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      e.stopPropagation();
      const now = Date.now();
      typed.current.text = now - typed.current.at > 700 ? e.key : typed.current.text + e.key;
      typed.current.at = now;
      const hit = buttons.find((b) =>
        b.textContent?.toLowerCase().startsWith(typed.current.text.toLowerCase()),
      );
      hit?.focus();
    }
  };

  return (
    <div className={`field menu ${className}`.trim()} ref={root}>
      <span id={`${id}-label`} className={triggerContent ? "sr" : undefined}>
        {label}
      </span>
      <button
        ref={trigger}
        type="button"
        className="menu-trigger"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        disabled={disabled}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => setOpen(!open)}
      >
        <span id={`${id}-value`}>{triggerContent ?? selected?.label ?? placeholder}</span>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: the popover routes keys to its option buttons
        // biome-ignore lint/a11y/useSemanticElements: a fieldset would add a border and legend to a floating menu
        <div
          ref={attachPopover}
          id={`${id}-list`}
          className="menu-popover"
          role="group"
          aria-labelledby={`${id}-label`}
          data-owns-keys
          onKeyDown={onKeyDown}
        >
          {modes}
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="menu-option"
              {...pressed(o)}
              disabled={o.disabled ?? false}
              onClick={() => {
                onChange(o.value);
                if (!picked) close(true);
              }}
            >
              <span>{o.label}</span>
              {o.hint ? <span className="muted small">{o.hint}</span> : null}
              {o.checks && picked?.includes(o.value) ? (
                <Check size={14} strokeWidth={2} aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
