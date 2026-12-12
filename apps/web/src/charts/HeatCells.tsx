import { PlotFrame } from "./PlotFrame.tsx";

export interface HeatCell {
  col: number;
  row: number;
  level: number;
}

const CELL = 12;
const GAP = 2;

export const HeatCells = ({ cells, label }: { cells: HeatCell[]; label: string }) => {
  const cols = Math.max(0, ...cells.map((c) => c.col)) + 1;
  const rows = Math.max(0, ...cells.map((c) => c.row)) + 1;
  return (
    <PlotFrame width={cols * (CELL + GAP)} height={rows * (CELL + GAP)} label={label}>
      {cells.map((c) => (
        <rect
          key={`${c.col}-${c.row}`}
          x={c.col * (CELL + GAP)}
          y={c.row * (CELL + GAP)}
          width={CELL}
          height={CELL}
          rx="2"
          fill="var(--accent)"
          fillOpacity={0.12 + 0.88 * Math.min(1, Math.max(0, c.level))}
        />
      ))}
    </PlotFrame>
  );
};
