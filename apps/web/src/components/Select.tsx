import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { leaveRef } from "../lib/motion.ts";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export const Select = ({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose",
  disabled = false,
  triggerContent,
  className = "",
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  triggerContent?: ReactNode;
  className?: string;
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((o) => o.value === value);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    const target =
      root.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      root.current?.querySelector<HTMLElement>(".menu-option");
    target?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close(true);
      return;
    }
    const buttons = [
      ...(root.current?.querySelectorAll<HTMLElement>(".menu-option:not(:disabled)") ?? []),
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
        aria-haspopup="listbox"
        aria-expanded={open}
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
        <div ref={leaveRef} className="menu-popover" data-owns-keys onKeyDown={onKeyDown}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="menu-option"
              aria-pressed={o.value === value}
              disabled={o.disabled ?? false}
              onClick={() => {
                onChange(o.value);
                close(true);
              }}
            >
              <span>{o.label}</span>
              {o.hint ? <span className="muted small">{o.hint}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
