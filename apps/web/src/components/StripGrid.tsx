import { addDays, type IsoDate, type Period, periodContains } from "@finances/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { PlotFrame } from "../charts/PlotFrame.tsx";
import type { StripLayout } from "../lib/stripLayout.ts";
import { StripTip, type TipAnchor } from "./StripTip.tsx";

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
  tip: (date: IsoDate) => string;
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
  const [anchor, setAnchor] = useState<TipAnchor | null>(null);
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

  const cellRows = new Map(cells.map((c) => [`${c.col}:${c.row}`, c.day.date]));

  const nearest = (e: PointerEvent | React.MouseEvent): IsoDate | null => {
    const svg = frame.current;
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    const scale = box.width / width;
    const x = (e.clientX - box.left) / scale - PAD;
    const y = (e.clientY - box.top) / scale - PAD;
    const col = Math.min(columns - 1, Math.max(0, Math.round((x - geo.cell / 2) / geo.step)));
    const row = Math.min(ROWS - 1, Math.max(0, Math.round((y - CELL / 2) / STEP)));
    return cellRows.get(`${col}:${row}`) ?? null;
  };

  const show = (date: IsoDate | null) => {
    setHover(date);
    const rect = date
      ? frame.current?.querySelector(`[data-cell="${date}"]`)?.getBoundingClientRect()
      : null;
    setAnchor(rect ? { x: rect.left + rect.width / 2, y: rect.top } : null);
  };

  useEffect(() => {
    if (!hover) return;
    const clear = () => {
      setHover(null);
      setAnchor(null);
    };
    const outside = (e: Event) => {
      if (!frame.current?.contains(e.target as Node)) clear();
    };
    window.addEventListener("scroll", clear, true);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("pointerdown", outside);
    };
  }, [hover]);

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
    <>
      <PlotFrame
        ref={frame}
        onPointerMove={(e) => show(nearest(e))}
        onPointerDown={(e) => show(nearest(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && show(null)}
        onClick={(e) => {
          const date = nearest(e);
          if (date && !info.disabled(date)) info.select(date);
        }}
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
              onFocus={() => {
                show(day.date);
                setCursor(day.date);
              }}
              onBlur={() => show(null)}
              onKeyDown={(e) => {
                move(e, day.date);
                if (off || (e.key !== "Enter" && e.key !== " ")) return;
                e.preventDefault();
                info.select(day.date);
              }}
            />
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
      {hover && anchor && frame.current?.parentElement && (
        <StripTip
          text={info.tip(hover)}
          anchor={anchor}
          bounds={frame.current.parentElement.getBoundingClientRect()}
        />
      )}
    </>
  );
};
