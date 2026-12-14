import { Line } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";

export const Sparkline = ({
  values,
  width = 80,
  height = 24,
  label,
}: {
  values: number[];
  width?: number;
  height?: number;
  label: string;
}) => {
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const points = values.map((v, i) => ({
    x: values.length < 2 ? width / 2 : (i / (values.length - 1)) * width,
    y: height - ((v - lo) / span) * height,
  }));
  return (
    <PlotFrame width={width} height={height} label={label}>
      <Line points={points} stroke="var(--accent-line)" strokeWidth="1.5" strokeLinejoin="round" />
    </PlotFrame>
  );
};
