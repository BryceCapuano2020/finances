import { formatAxis, formatDollars, type RoomFigures } from "@finances/core";
import { HeatCells } from "../charts/HeatCells.tsx";
import { Sparkline } from "../charts/Sparkline.tsx";
import type { RoomId } from "../lib/hashRoute.ts";

export type LiveFigures = RoomFigures & { wealth: { line: number[] } };

const SEGMENTS = ["a", "b", "c", "d", "e", "f", "g"];

export const figureText = (id: RoomId, figures: LiveFigures, compact = false): string | null => {
  if (id === "spending") return formatDollars(figures.spending.spentCents);
  if (id === "review") return String(figures.review.count);
  if (id === "plan") {
    const left = formatDollars(figures.plan.flexLeftCents);
    return compact ? left : `${left} left`;
  }
  if (id === "wealth") {
    const { netWorthCents } = figures.wealth;
    return compact ? formatAxis(netWorthCents).toLowerCase() : formatDollars(netWorthCents);
  }
  return null;
};

const percent = (fraction: number): string =>
  `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;

export const FigureVisual = ({ id, figures }: { id: RoomId; figures: LiveFigures }) => {
  if (id === "spending") {
    const cells = figures.spending.heat.map((shade, col) => ({ col, row: 0, level: shade / 4 }));
    return (
      <span className="figure-visual heat">
        <HeatCells cells={cells} label="Spending, last 14 days" />
      </span>
    );
  }
  if (id === "review") {
    const filled = Math.round(figures.review.doneFraction * SEGMENTS.length);
    return (
      <span className="figure-visual segments" aria-hidden="true">
        {SEGMENTS.map((id, i) => (
          <i key={id} className={i < filled ? "on" : undefined} />
        ))}
      </span>
    );
  }
  if (id === "plan") {
    return (
      <span className="figure-visual bar" aria-hidden="true">
        <i style={{ width: percent(figures.plan.usedFraction) }} />
      </span>
    );
  }
  if (id === "wealth" && figures.wealth.line.length > 1) {
    return (
      <span className="figure-visual line">
        <Sparkline values={figures.wealth.line} width={160} label="Net worth, last 12 months" />
      </span>
    );
  }
  return null;
};
