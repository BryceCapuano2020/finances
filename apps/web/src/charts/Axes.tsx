export interface GridLine {
  y: number;
  label: string;
}

export interface DateTick {
  x: number;
  date: string;
  label: string;
}

export const Gridlines = ({ lines, width }: { lines: GridLine[]; width: number }) => (
  <>
    {lines.map((g) => (
      <g key={g.y}>
        <line x1="0" x2={width} y1={g.y} y2={g.y} className="hchart-grid" />
        <text x="-12" y={g.y} className="hchart-text" textAnchor="end" dominantBaseline="middle">
          {g.label}
        </text>
      </g>
    ))}
  </>
);

const EDGE = 20;

export const DateTicks = ({ ticks, y, width }: { ticks: DateTick[]; y: number; width: number }) => (
  <>
    {ticks.map((t) => (
      <text
        key={t.date}
        data-date={t.date}
        x={t.x}
        y={y}
        className="hchart-text"
        textAnchor={t.x < EDGE ? "start" : t.x > width - EDGE ? "end" : "middle"}
      >
        {t.label}
      </text>
    ))}
  </>
);

export const DirectLabel = ({
  x,
  y,
  className,
  children,
}: {
  x: number;
  y: number;
  className: string;
  children: React.ReactNode;
}) => (
  <text x={x} y={y} dominantBaseline="middle" className={className}>
    {children}
  </text>
);
