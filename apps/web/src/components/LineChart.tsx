export interface Line {
  name: string;
  values: number[];
  color: string;
}

const W = 600;
const H = 140;

export const LineChart = ({
  lines,
  label,
  fill,
  format,
}: {
  lines: Line[];
  label: string;
  fill?: boolean;
  format(v: number): string;
}) => {
  const all = lines.flatMap((l) => l.values);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const path = (values: number[]) =>
    values
      .map((v, i) => {
        const x = values.length > 1 ? (i / (values.length - 1)) * W : 0;
        const y = H - 6 - ((v - min) / span) * (H - 12);
        return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  if (all.length === 0) return <p className="muted pad">No data yet.</p>;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
        {lines.map((l, i) => (
          <g key={l.name}>
            {fill && i === 0 ? (
              <path d={`${path(l.values)} L${W} ${H} L0 ${H} Z`} fill={l.color} fillOpacity="0.1" />
            ) : null}
            <path
              d={path(l.values)}
              fill="none"
              stroke={l.color}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </svg>
      <div className="chart-axis num">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
      {lines.length > 1 ? (
        <div className="legend">
          {lines.map((l) => (
            <span key={l.name}>
              <i style={{ background: l.color }} />
              {l.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};
