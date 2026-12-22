import type { CompareTo, PeriodKind } from "@finances/core";
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { compareOptions } from "../../lib/compare.ts";
import { trapTab } from "../../lib/focusTrap.ts";
import type { SpendingChart } from "../../lib/hero.ts";

const CHARTS: { value: SpendingChart; label: string }[] = [
  { value: "flexible", label: "Flexible only" },
  { value: "difference", label: "Difference only" },
];

const Group = ({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
}) => (
  <fieldset className="customize-group">
    <legend>{legend}</legend>
    {options.map((o) => (
      <label key={o.value} className="customize-option">
        <input
          type="radio"
          name={name}
          value={o.value}
          checked={o.value === value}
          disabled={o.disabled}
          onChange={() => onChange(o.value)}
        />
        {o.label}
      </label>
    ))}
  </fieldset>
);

export const Customize = ({
  kind,
  chart,
  to,
  available,
  onChart,
  onTo,
}: {
  kind: PeriodKind;
  chart: SpendingChart;
  to: CompareTo;
  available: Record<CompareTo, boolean>;
  onChart: (chart: SpendingChart) => void;
  onTo: (to: CompareTo) => void;
}) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    const away = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node)) return;
      setOpen(false);
      button.current?.focus();
    };
    let pointer = false;
    const onKey = (e: KeyboardEvent) => {
      pointer = false;
      const popover = root.current?.querySelector<HTMLElement>(".customize-popover");
      if (popover && root.current?.contains(e.target as Node)) trapTab(e, popover);
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const down = () => {
      pointer = true;
    };
    const focusAway = (e: FocusEvent) => {
      if (!pointer && !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("click", away);
    document.addEventListener("focusin", focusAway);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", away);
      document.removeEventListener("focusin", focusAway);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="customize" ref={root}>
      <button
        ref={button}
        type="button"
        className="customize-button"
        data-focus="customize"
        aria-label="Customize"
        title="Customize"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : setOpen(true))}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
      </button>
      {open ? (
        <div className="customize-popover" role="dialog" aria-label="Customize chart">
          <Group
            legend="Chart"
            name="chart"
            value={chart}
            options={CHARTS}
            onChange={(v) => onChart(v as SpendingChart)}
          />
          <Group
            legend="Compare to"
            name="compare"
            value={to}
            options={compareOptions(kind).map((o) => ({ ...o, disabled: !available[o.value] }))}
            onChange={(v) => onTo(v as CompareTo)}
          />
        </div>
      ) : null}
    </div>
  );
};
