import {
  billsLeftCents,
  comparePeriod,
  formatDollars,
  heroFigures,
  periodCompareAvailability,
  projectedCurve,
} from "@finances/core";
import { useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { Select } from "../../components/Select.tsx";
import { useData } from "../../data.tsx";
import { useCompareTo } from "../../hooks/useCompareTo.ts";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { compareOptions, referenceName, referencePoint } from "../../lib/compare.ts";
import { heroChip, projectedVisible } from "../../lib/hero.ts";
import { budgetMonth, periodLabel, periodThrough } from "../../lib/periodView.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const Hero = () => {
  const { snapshot, today, historyFrom } = useData();
  const [period] = usePeriod();
  const month = budgetMonth(period);
  const figures = heroFigures(snapshot, month, today);
  const available = periodCompareAvailability(snapshot, period, today, historyFrom);
  const [to, setTo] = useCompareTo(available);
  const cmp = comparePeriod(snapshot, period, today, to, historyFrom);
  const name = referenceName(to, cmp.referenceLabel);
  const hasReference = cmp.referenceTotalCents > 0;
  const chip = hasReference
    ? heroChip(cmp.deltaCents, to === "usual" ? cmp.referenceToDateCents : undefined)
    : null;
  const versus = /^(Usual|Last|Yesterday)/.test(name) ? name.toLowerCase() : name;
  const chipText = !hasReference
    ? "Not enough history"
    : !chip
      ? `vs ${versus}`
      : to === "usual"
        ? chip.amount
        : `${chip.amount} vs ${versus}`;
  const through = periodThrough(period, today);
  const monthly = period.kind === "month";
  const projection =
    hasReference && monthly && projectedVisible(through) && figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const [hovered, setHovered] = useState<number | null>(null);
  const hover = hovered !== null && hovered < cmp.current.length ? hovered : null;
  const shown = hover === null ? cmp.spentCents : (cmp.current[hover] ?? cmp.spentCents);
  const pointKind = period.kind === "week" || period.kind === "year" ? period.kind : null;
  return (
    <section className="hero" aria-label="Spending pace">
      <header className="hero-head">
        <h1 tabIndex={-1}>{periodLabel(period)}</h1>
        {period.start > today ? <span className="tag quiet">Upcoming</span> : null}
      </header>
      <h2 className="hero-number num">{formatDollars(shown)}</h2>
      <Select
        label="Compare"
        value={to}
        options={compareOptions(period.kind).map((o) => ({ ...o, disabled: !available[o.value] }))}
        onChange={(v) => setTo(v as typeof to)}
        className="compare"
        triggerContent={
          <span className={`chip compare-chip ${chip && chip.tone !== "neutral" ? chip.tone : ""}`}>
            {chip ? <span aria-hidden="true">{chip.arrow === "down" ? "↓" : "↑"}</span> : null}
            {chipText}
          </span>
        }
      />
      <PaceChart
        current={cmp.current}
        reference={hasReference ? cmp.reference : []}
        projection={projection}
        period={period}
        hover={hover}
        onHover={setHovered}
        referenceName={name}
        label={`Spent and ${name}`}
      />
      <div className="hero-stats">
        {hasReference && pointKind ? (
          <Figure
            label={`${name} by ${referencePoint(pointKind, through)}`}
            value={formatDollars(cmp.referenceToDateCents)}
          />
        ) : null}
        {monthly ? (
          <>
            <Figure label="Flex left" value={formatDollars(figures.flexLeftCents)} />
            <Figure
              label="Bills left"
              value={formatDollars(billsLeftCents(snapshot, month, today))}
            />
            <Figure label="Days left" value={String(figures.daysLeft)} />
          </>
        ) : null}
      </div>
      <Breakdown slices={figures.breakdown} />
      <CalendarSection month={month} day={period.kind === "day" ? period.start : undefined} />
    </section>
  );
};
