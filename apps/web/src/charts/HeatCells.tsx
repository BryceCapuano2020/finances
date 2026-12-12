import type { Shade } from "@finances/core";
import type { KeyboardEvent } from "react";
import { PlotFrame } from "./PlotFrame.tsx";

export interface HeatCell {
  col: number;
  row: number;
  level?: number;
  shade?: Shade;
  label?: string;
  onSelect?: () => void;
  selected?: boolean;
  today?: boolean;
  muted?: boolean;
}

export interface HeatColumn {
  col: number;
  label: string;
  onSelect: () => void;
}

const CELL = 12;
const GAP = 2;
const STEP = CELL + GAP;
const BAR = 4;
const OUTLINE = 2;
const PAD = 3;

const targetProps = (label: string, select: () => void) => ({
  role: "button",
  tabIndex: -1,
  "aria-label": label,
  onClick: select,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    select();
  },
});

const classOf = (c: HeatCell): string | undefined =>
  c.shade === undefined ? undefined : `heat-cell shade-${c.shade}${c.muted ? " muted" : ""}`;

const outlineOf = (cells: HeatCell[]) => {
  const picked = cells.filter((c) => c.selected);
  if (picked.length === 0) return null;
  const cols = picked.map((c) => c.col);
  const rows = picked.map((c) => c.row);
  const x = Math.min(...cols) * STEP - OUTLINE;
  const y = Math.min(...rows) * STEP - OUTLINE;
  return {
    x,
    y,
    width: (Math.max(...cols) + 1) * STEP - GAP - x + OUTLINE,
    height: (Math.max(...rows) + 1) * STEP - GAP - y + OUTLINE,
  };
};

export const HeatCells = ({
  cells,
  label,
  columns = [],
}: {
  cells: HeatCell[];
  label: string;
  columns?: HeatColumn[];
}) => {
  const cols = Math.max(0, ...cells.map((c) => c.col)) + 1;
  const rows = Math.max(0, ...cells.map((c) => c.row)) + 1;
  const barY = rows * STEP;
  const outline = outlineOf(cells);
  return (
    <PlotFrame
      width={cols * STEP - GAP + 2 * PAD}
      height={barY + (columns.length > 0 ? BAR : -GAP) + 2 * PAD}
      margin={{ left: PAD, top: PAD }}
      label={label}
      role={columns.length > 0 || cells.some((c) => c.onSelect) ? "group" : "img"}
    >
      {cells.map((c) => (
        <rect
          key={`${c.col}-${c.row}`}
          className={classOf(c)}
          x={c.col * STEP}
          y={c.row * STEP}
          width={CELL}
          height={CELL}
          rx="2"
          fill={c.level === undefined ? undefined : "var(--accent)"}
          fillOpacity={
            c.level === undefined ? undefined : 0.12 + 0.88 * Math.min(1, Math.max(0, c.level))
          }
          {...(c.onSelect ? targetProps(c.label ?? "", c.onSelect) : {})}
        />
      ))}
      {columns.map((c) => (
        <rect
          key={c.col}
          className="heat-week"
          x={c.col * STEP}
          y={barY}
          width={CELL}
          height={BAR}
          rx="2"
          {...targetProps(c.label, c.onSelect)}
        />
      ))}
      {cells
        .filter((c) => c.today)
        .map((c) => (
          <rect
            key={`today-${c.col}-${c.row}`}
            className="heat-today"
            x={c.col * STEP - 1}
            y={c.row * STEP - 1}
            width={CELL + 2}
            height={CELL + 2}
            rx="3"
          />
        ))}
      {outline ? <rect className="heat-outline" rx="4" {...outline} /> : null}
    </PlotFrame>
  );
};
