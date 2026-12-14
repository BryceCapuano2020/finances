import { PlotFrame } from "./PlotFrame.tsx";

interface HeatCell {
  col: number;
  row: number;
  level: number;
}

const CELL = 12;
const GAP = 2;
const STEP = CELL + GAP;
const PAD = 3;

export const HeatCells = ({ cells, label }: { cells: HeatCell[]; label: string }) => {
  const cols = Math.max(0, ...cells.map((c) => c.col)) + 1;
  const rows = Math.max(0, ...cells.map((c) => c.row)) + 1;
  return (
    <PlotFrame
      width={cols * STEP - GAP + 2 * PAD}
      height={rows * STEP - GAP + 2 * PAD}
      margin={{ left: PAD, top: PAD }}
      label={label}
      role="img"
    >
      {cells.map((c) => (
        <rect
          key={`${c.col}-${c.row}`}
          x={c.col * STEP}
          y={c.row * STEP}
          width={CELL}
          height={CELL}
          rx="2"
          fill="var(--accent)"
          fillOpacity={0.22 + 0.78 * Math.min(1, Math.max(0, c.level))}
        />
      ))}
    </PlotFrame>
  );
};
