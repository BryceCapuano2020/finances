import { formatAxis } from "@finances/core";
import { formatNet } from "../lib/format.ts";

export interface EndLabel {
  name: string;
  cents: number;
  y: number;
}

export const PLOT_HEIGHT = 220;

export const YTicks = ({ ticks }: { ticks: { cents: number; y: number }[] }) => (
  <>
    {ticks.map((t) => (
      <span key={t.cents} className="spend-ytick num" style={{ top: `${t.y * 100}%` }}>
        {formatAxis(t.cents)}
      </span>
    ))}
  </>
);

export const XTicks = ({ ticks }: { ticks: { x: number; label: string }[] }) => (
  <>
    {ticks.map((t, i) => (
      <span
        key={t.label}
        className={`spend-xtick num ${i === 0 ? "start" : i === ticks.length - 1 ? "end" : ""}`}
        style={{ left: `${t.x * 100}%` }}
      >
        {t.label}
      </span>
    ))}
  </>
);

export const EndLabels = ({ labels }: { labels: EndLabel[] }) => (
  <>
    {labels.map((l) => (
      <span key={l.name} className="spend-end" style={{ top: l.y }}>
        <span>{l.name}</span>
        <b className="num">{formatNet(l.cents)}</b>
      </span>
    ))}
  </>
);
