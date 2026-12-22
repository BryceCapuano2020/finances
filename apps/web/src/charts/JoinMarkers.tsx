export interface JoinMarker {
  x: number;
  date: string;
  names: string[];
}

const LINE_HEIGHT = 12;
const ROWS = 3;

const label = (names: string[]): string =>
  names.length > 1 ? `${names[0]} +${names.length - 1}` : (names[0] ?? "");

/** A dashed line on each day an account's history begins, named after the account. */
export const JoinMarkers = ({
  markers,
  width,
  height,
}: {
  markers: JoinMarker[];
  width: number;
  height: number;
}) =>
  markers.map((m, i) => (
    <g key={m.date} className="wealth-join" data-date={m.date}>
      <title>{`${m.names.join(", ")} added`}</title>
      <line x1={m.x} x2={m.x} y1="0" y2={height} />
      <text
        x={m.x > width / 2 ? m.x - 4 : m.x + 4}
        y={LINE_HEIGHT * ((i % ROWS) + 1)}
        textAnchor={m.x > width / 2 ? "end" : "start"}
      >
        {label(m.names)}
      </text>
    </g>
  ));
