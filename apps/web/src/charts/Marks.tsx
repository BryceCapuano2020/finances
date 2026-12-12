import type { SVGProps } from "react";
import { areaPath, bandPath, type Pt, pointsPath } from "./path.ts";

type PathProps = Omit<SVGProps<SVGPathElement>, "d" | "points">;

export const Line = ({ points, ...rest }: { points: Pt[] } & PathProps) => (
  <path d={pointsPath(points)} fill="none" {...rest} />
);

export const ReferenceLine = ({
  points,
  dash,
  ...rest
}: { points: Pt[]; dash?: string | undefined } & PathProps) => (
  <Line points={points} strokeDasharray={dash} {...rest} />
);

export const Area = ({ points, bottom, ...rest }: { points: Pt[]; bottom: number } & PathProps) => (
  <path d={areaPath(points, bottom)} stroke="none" {...rest} />
);

export const Band = ({ upper, lower, ...rest }: { upper: Pt[]; lower: Pt[] } & PathProps) => (
  <path d={bandPath(upper, lower)} stroke="none" {...rest} />
);

export const Baseline = ({
  y,
  width,
  className,
}: {
  y: number;
  width: number;
  className?: string;
}) => <line x1="0" x2={width} y1={y} y2={y} className={className} />;

export const TodayRule = ({ x, height }: { x: number; height: number }) => (
  <line className="spend-today" x1={x} x2={x} y1="0" y2={height} />
);

export const Crosshair = ({ x, y, height }: { x: number; y: number; height: number }) => (
  <>
    <line x1={x} x2={x} y1="0" y2={height} className="hchart-cross" />
    <circle
      className="hchart-dot"
      cx={x}
      cy={y}
      r="4"
      fill="var(--chart-line)"
      stroke="#fff"
      strokeWidth="2"
    />
  </>
);
