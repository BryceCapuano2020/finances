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
  hidden,
  children,
}: {
  x: number;
  y: number;
  className: string;
  /** Keep the text out of the accessible name when a parent label already says it. */
  hidden?: boolean;
  children: React.ReactNode;
}) => (
  <text
    x={x}
    y={y}
    dominantBaseline="middle"
    className={className}
    aria-hidden={hidden ? "true" : undefined}
  >
    {children}
  </text>
);

export interface EndTag {
  name: string;
  value: string;
  y: number;
}

export const EndTags = ({ tags, x }: { tags: EndTag[]; x: number }) => (
  <>
    {tags.map((t) => (
      <g key={t.name} className="hchart-end">
        <text x={x} y={t.y - 7} className="hchart-end-name" dominantBaseline="middle">
          {t.name}
        </text>
        <text x={x} y={t.y + 8} className="hchart-end-value num" dominantBaseline="middle">
          {t.value}
        </text>
      </g>
    ))}
  </>
);
