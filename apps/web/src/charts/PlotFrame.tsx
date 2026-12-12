import type { ReactNode, SVGProps } from "react";

export interface Margin {
  left: number;
  top: number;
}

export const PlotFrame = ({
  width,
  height,
  margin,
  label,
  children,
  ...svg
}: {
  width: number;
  height: number;
  margin?: Margin;
  label: string;
  children: ReactNode;
} & Omit<SVGProps<SVGSVGElement>, "width" | "height" | "children">) => (
  <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} {...svg}>
    {margin ? <g transform={`translate(${margin.left} ${margin.top})`}>{children}</g> : children}
  </svg>
);
