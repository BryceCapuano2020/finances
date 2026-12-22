import { planChange } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { useToastAfterSave } from "../../hooks/useToastAfterSave.ts";
import { formatDollars } from "../../lib/format.ts";
import { centsToInput, parsePlanned } from "../../lib/moneyInput.ts";
import { action } from "../../telemetry/action.ts";

const planButton = (name: string, own: HTMLButtonElement | null) =>
  own?.isConnected
    ? own
    : document.querySelector<HTMLButtonElement>(
        `button[aria-label="Edit plan for ${CSS.escape(name)}"], button[aria-label="Set plan for ${CSS.escape(name)}"]`,
      );

const PLAN_CELLS =
  'button[aria-label^="Edit plan for "], button[aria-label^="Set plan for "], input.plan-input';

const neighbourCell = (from: HTMLInputElement, step: 1 | -1): HTMLElement | null => {
  const cells = [...document.querySelectorAll<HTMLElement>(PLAN_CELLS)];
  return cells[cells.indexOf(from) + step] ?? null;
};

export const PlanCell = ({
  name,
  cents,
  shownCents = cents,
  readOnly = false,
  accepts = () => true,
  onSave,
  onUndo,
}: {
  name: string;
  cents: number;
  shownCents?: number;
  readOnly?: boolean;
  accepts?: (cents: number) => boolean;
  onSave: (cents: number) => unknown;
  onUndo?: (saved: number) => unknown;
}) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const announce = useToastAfterSave();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    if (open) {
      finished.current = false;
      input.current?.select();
    }
  }, [open]);

  const close = (focusAfter: boolean) => {
    finished.current = true;
    setError(null);
    setOpen(false);
    if (focusAfter) setTimeout(() => planButton(name, trigger.current)?.focus());
  };

  const commit = (focusAfter: boolean) => {
    if (finished.current) return;
    const text = input.current?.value.trim() ?? "";
    const parsed = text === "" ? { ok: true as const, cents: 0 } : parsePlanned(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const change = planChange(shownCents, parsed.cents);
    if (change !== "none" && !accepts(parsed.cents)) {
      setError("Invalid");
      return;
    }
    if (change !== "none") {
      announce(
        () => onSave(parsed.cents),
        change === "cleared" ? `${name} plan cleared` : "Plan saved",
        {
          label: "Undo",
          run: () => (onUndo ? onUndo(parsed.cents) : onSave(cents)),
          ...(change === "cleared"
            ? { focus: `button[aria-label$=" plan for ${CSS.escape(name)}"]` }
            : {}),
        },
      );
    }
    close(focusAfter);
  };

  const shown = formatDollars(shownCents);
  if (readOnly) return <span className="plan-static num">{shown}</span>;

  if (open) {
    return (
      <span className="plan-edit">
        {error ? (
          <span className="plan-error" role="alert">
            {error}
          </span>
        ) : null}
        <input
          ref={input}
          {...action("budget.set-planned")}
          className={`plan-input num r ${error ? "invalid" : ""}`}
          aria-label={`Plan for ${name}`}
          aria-invalid={error !== null}
          inputMode="decimal"
          defaultValue={shownCents > 0 ? centsToInput(shownCents) : ""}
          onChange={() => setError(null)}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              const next = neighbourCell(e.currentTarget, e.shiftKey ? -1 : 1);
              commit(false);
              if (!finished.current || next) e.preventDefault();
              if (finished.current) next?.click();
            }
            if (e.key === "Enter") commit(true);
            if (e.key === "Escape") {
              e.stopPropagation();
              close(true);
            }
          }}
          onBlur={() => commit(false)}
        />
      </span>
    );
  }

  return (
    <button
      ref={trigger}
      type="button"
      className={cents > 0 ? "plan-value num" : "plan-set"}
      data-length={shown.length > 9 ? "longer" : shown.length > 7 ? "long" : undefined}
      {...action("budget.set-planned")}
      aria-label={cents > 0 ? `Edit plan for ${name}` : `Set plan for ${name}`}
      aria-description={cents > 0 ? shown : undefined}
      onClick={() => setOpen(true)}
    >
      {cents > 0 ? <span aria-hidden="true">{shown}</span> : "Set"}
    </button>
  );
};
