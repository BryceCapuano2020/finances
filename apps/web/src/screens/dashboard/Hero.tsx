import {
  billsLeftCents,
  billsPaid,
  formatDollars,
  formatSigned,
  heroFigures,
  periodCompareAvailability,
  projectedCurve,
} from "@finances/core";
import { useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { useSpendingChoice } from "../../hooks/useSpendingChoice.ts";
import { referenceName, referencePoint, versusName } from "../../lib/compare.ts";
import { gapSeries, heroChip, projectedVisible, spendingView } from "../../lib/hero.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { budgetMonth, periodLabel, periodThrough } from "../../lib/periodView.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";
import { Customize } from "./Customize.tsx";
import { NeedsBanner } from "./NeedsBanner.tsx";
import { SpendingKey } from "./SpendingKey.tsx";
import { SpendingSide } from "./SpendingSide.tsx";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const Hero = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const snapshot = coreSnapshot(webSnapshot);
  const [period] = usePeriod();
  const month = budgetMonth(period);
  const figures = heroFigures(snapshot, month, today);
  const available = periodCompareAvailability(snapshot, period, today, historyFrom);
  const { chart: picked, to, setChart, setTo } = useSpendingChoice(available);
  const { cmp, bills, flexibleCents } = spendingView(
    snapshot,
    period,
    today,
    to,
    historyFrom,
    picked,
  );
  const name = referenceName(to, cmp.referenceLabel, period.kind);
  const versus = versusName(name);
  const hasReference = cmp.referenceTotalCents > 0;
  const chart = hasReference ? picked : picked === "difference" ? "flexible" : picked;
  const difference = chart === "difference";
  const chip = hasReference
    ? heroChip(cmp.deltaCents, to === "usual" ? cmp.referenceToDateCents : undefined)
    : null;
  const chipText = !hasReference
    ? "Not enough history"
    : difference
      ? `Spent ${formatDollars(cmp.spentCents)}`
      : chip
        ? `${chip.amount} vs ${versus}`
        : `vs ${versus}`;
  const through = periodThrough(period, today);
  const monthly = period.kind === "month";
  const projection =
    hasReference && monthly && projectedVisible(through) && figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const [hovered, setHovered] = useState<number | null>(null);
  const hover = hovered !== null && hovered < cmp.current.length ? hovered : null;
  const index = hover ?? cmp.current.length - 1;
  const gap = gapSeries(cmp.current, cmp.reference, false).line;
  const shown = difference
    ? formatSigned(gap[index] ?? 0)
    : formatDollars(cmp.current[index] ?? cmp.spentCents);
  const leadLabel = difference
    ? `Against ${versus}`
    : chart === "band"
      ? "Spent"
      : "Flexible spent";
  const pointKind = period.kind === "week" || period.kind === "year" ? period.kind : null;
  const referenceLabel = !hasReference
    ? null
    : pointKind
      ? `${name} by ${referencePoint(pointKind, through)}`
      : monthly
        ? `${name} by today`
        : null;
  return (
    <section className="hero" aria-label="Spending pace">
      <header className="hero-head">
        <h1 tabIndex={-1}>{periodLabel(period)}</h1>
        {period.start > today ? <span className="tag quiet">Upcoming</span> : null}
        <Customize
          kind={period.kind}
          chart={picked}
          to={to}
          available={available}
          onChart={setChart}
          onTo={setTo}
        />
      </header>
      <div className="hero-lead">
        <div className="label">{leadLabel}</div>
        <h2 className="hero-number num">{shown}</h2>
        <span
          className={`chip compare-chip ${!difference && chip && chip.tone !== "neutral" ? chip.tone : ""}`}
        >
          {!difference && chip ? (
            <span aria-hidden="true">{chip.arrow === "down" ? "↓" : "↑"}</span>
          ) : null}
          {chipText}
        </span>
      </div>
      <div className="hero-body">
        <div className="hero-main">
          <PaceChart
            current={cmp.current}
            reference={hasReference ? cmp.reference : []}
            projection={projection}
            period={period}
            hover={hover}
            onHover={setHovered}
            referenceName={name}
            versus={versus}
            label={`Spent and ${name}`}
            chart={chart}
            bills={bills}
          />
          <SpendingKey
            chart={chart}
            name={name}
            versus={versus}
            projected={projection !== null}
            hasReference={hasReference}
          />
        </div>
        <SpendingSide
          referenceLabel={referenceLabel}
          referenceCents={cmp.referenceToDateCents}
          projectedLabel={chart === "band" ? "Projected total" : "Projected flexible"}
          projectedCents={projection?.at(-1) ?? null}
          flexibleCents={chart === "band" && monthly ? flexibleCents : null}
          bills={monthly ? billsPaid(snapshot, month, today) : null}
        />
      </div>
      <NeedsBanner />
      <div className="hero-stats">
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
      <CalendarSection />
    </section>
  );
};
