import { type ChartPoint, gapAreas } from "@finances/core";

export const GapShade = ({ line, reference }: { line: ChartPoint[]; reference: ChartPoint[] }) =>
  gapAreas(line, reference).map(({ under, points }) => (
    <path
      key={`${points[0]?.x} ${points[0]?.y}`}
      className="spend-gap"
      data-under={under}
      d={`M${points.map((p) => `${p.x},${p.y}`).join("L")}Z`}
      fill={under ? "var(--pos)" : "var(--text-3)"}
      fillOpacity="0.14"
      stroke="none"
    />
  ));
