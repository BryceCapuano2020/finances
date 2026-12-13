import { addDays, type IsoDate, type Period, periodContains } from "@finances/core";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { PlotFrame } from "../charts/PlotFrame.tsx";
import type { StripLayout } from "../lib/stripLayout.ts";

const CELL = 12;
const GAP = 4;
const STEP = CELL + GAP;
const PAD = 2;
const ROWS = 7;
const WEEK = 7;
const PHONE = "(max-width: 640px)";

const columnGeometry = (columns: number, width: number | null) => {
  if (width === null) return { step: STEP, gap: GAP, cell: CELL, total: columns * STEP - GAP };
  const inner = width - 2 * PAD;
  const wide = (inner + GAP) / columns >= STEP;
  const gap = wide ? GAP : GAP / 2;
  const step = (inner + gap) / columns;
  return { step, gap, cell: step - gap, total: inner };
};

const MOVES: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -WEEK,
  ArrowRight: WEEK,
};

export interface StripCellInfo {
  disabled: (date: IsoDate) => boolean;
  label: (date: IsoDate) => string;
  periodAt: (date: IsoDate) => Period;
  select: (date: IsoDate) => void;
  selected: Period;
  today: IsoDate;
}

export const StripGrid = ({
  layout,
  label,
  info,
}: {
  layout: StripLayout;
  label: string;
  info: StripCellInfo;
}) => {
  const { cells, columns } = layout;
  const [hover, setHover] = useState<IsoDate | null>(null);
  const [cursor, setCursor] = useState<IsoDate | null>(null);
  const frame = useRef<SVGSVGElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    const parent = frame.current?.parentElement;
    if (!parent) return;
    const measure = () =>
      setFit(window.matchMedia(PHONE).matches ? null : Math.floor(parent.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  const geo = columnGeometry(columns, fit);
  const width = geo.total + 2 * PAD;
  const dates = new Set(cells.map((c) => c.day.date));
  const hovered = hover ? info.periodAt(hover) : null;
  const stop =
    cursor && dates.has(cursor)
      ? cursor
      : (cells.find((c) => c.day.date === info.today) ?? cells[0])?.day.date;

  const move = (e: KeyboardEvent, date: IsoDate) => {
    const by = MOVES[e.key];
    if (by === undefined) return;
    e.preventDefault();
    const next = addDays(date, by);
    if (!dates.has(next) || info.disabled(next)) return;
    setCursor(next);
    frame.current?.querySelector<SVGElement>(`[data-cell="${next}"]`)?.focus();
  };

  return (
    <PlotFrame
      ref={frame}
      width={width}
      height={ROWS * STEP - GAP + 2 * PAD}
      margin={{ left: PAD, top: PAD }}
      label={label}
      role="group"
      style={{ "--w": `${width}px` } as React.CSSProperties}
      className={
        info.selected.kind === "day" || info.selected.kind === "week" ? "heat-few" : "heat-many"
      }
    >
      {cells.map(({ col, row, day }) => {
        const off = info.disabled(day.date);
        const classes = [
          "heat-cell",
          day.shade > 0 ? `shade-${day.shade}` : "",
          day.future ? "future" : "",
          off ? "off" : "",
          periodContains(info.selected, day.date) ? "selected" : "",
          hovered && periodContains(hovered, day.date) && !off ? "hover" : "",
        ];
        return (
          // biome-ignore lint/a11y/useSemanticElements: SVG cells cannot be buttons
          <rect
            key={day.date}
            className={classes.filter(Boolean).join(" ")}
            data-cell={day.date}
            x={col * geo.step}
            y={row * STEP}
            width={geo.cell}
            height={CELL}
            rx="2"
            role="button"
            tabIndex={day.date === stop && !off ? 0 : -1}
            aria-label={info.label(day.date)}
            aria-disabled={off || undefined}
            onClick={off ? undefined : () => info.select(day.date)}
            onMouseEnter={() => setHover(day.date)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => {
              setHover(day.date);
              setCursor(day.date);
            }}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              move(e, day.date);
              if (off || (e.key !== "Enter" && e.key !== " ")) return;
              e.preventDefault();
              info.select(day.date);
            }}
          >
            <title>{info.label(day.date)}</title>
          </rect>
        );
      })}
      {cells
        .filter((c) => c.day.date === info.today)
        .map((c) => (
          <rect
            key={c.day.date}
            className="heat-today"
            x={c.col * geo.step - 1}
            y={c.row * STEP - 1}
            width={geo.cell + 2}
            height={CELL + 2}
            rx="3"
          />
        ))}
    </PlotFrame>
  );
};
