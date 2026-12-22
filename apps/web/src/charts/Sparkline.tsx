import { Line } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import type { Pt } from "./path.ts";

export const Sparkline = ({
  values,
  width = 80,
  height = 24,
  label,
}: {
  /** One per slot along the width. Nothing is drawn for a null. */
  values: (number | null)[];
  width?: number;
  height?: number;
  label: string;
}) => {
  const known = values.filter((v) => v !== null);
  const lo = Math.min(...known);
  const span = Math.max(...known) - lo || 1;
  const runs: Pt[][] = [[]];
  for (const [i, v] of values.entries()) {
    if (v === null) {
      runs.push([]);
      continue;
    }
    const x = values.length < 2 ? width / 2 : (i / (values.length - 1)) * width;
    runs.at(-1)?.push({ x, y: height - ((v - lo) / span) * height });
  }
  return (
    <PlotFrame width={width} height={height} label={label}>
      {runs.map((points) => {
        const first = points[0];
        if (!first) return null;
        return points.length === 1 ? (
          <circle key={first.x} cx={first.x} cy={first.y} r="1" fill="var(--accent-line)" />
        ) : (
          <Line
            key={first.x}
            points={points}
            stroke="var(--accent-line)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        );
      })}
    </PlotFrame>
  );
};
