import {
  billsLeftCents,
  billsPaid,
  heroFigures,
  periodBreakdown,
  periodCompareAvailability,
  projectedCurve,
  projectedFlexibleCents,
  projectedSpendCents,
  vsAverageCents,
} from "@finances/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { useSpendingChoice } from "../../hooks/useSpendingChoice.ts";
import { referenceName, referencePoint, versusName } from "../../lib/compare.ts";
import { formatDollars, formatNet, formatSigned } from "../../lib/format.ts";
import { gapSeries, heroChip, landedAt, projectedVisible, spendingView } from "../../lib/hero.ts";
import { firstDataIndex } from "../../lib/heroHover.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { budgetMonth, periodLabel, periodThrough } from "../../lib/periodView.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";
import { Customize } from "./Customize.tsx";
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
  const hasReference = cmp.referenceComplete;
  const upcoming = period.start > today;
  const past = period.end < today;
  const chart = hasReference ? picked : picked === "difference" ? "flexible" : picked;
  const difference = chart === "difference";
  const through = periodThrough(period, today);
  const monthly = period.kind === "month";
  const length = Math.max(cmp.reference.length, cmp.current.length, 2);
  const todayIndex = cmp.current.length - 1;
  const [hovered, setHovered] = useState<number | null>(null);
  const hover = hovered !== null && hovered < length ? hovered : null;
  const index = Math.min(hover ?? todayIndex, todayIndex);
  const gapAt = vsAverageCents(cmp.current[index] ?? 0, cmp.reference[index] ?? 0);
  const chip = hasReference
    ? heroChip(gapAt, to === "usual" ? (cmp.reference[index] ?? 0) : undefined)
    : null;
  const pointKind = period.kind === "week" || period.kind === "year" ? period.kind : null;
  const referenceLabel =
    !hasReference || upcoming || cmp.referenceToDateCents === cmp.referenceTotalCents
      ? null
      : pointKind
        ? `${name} by ${referencePoint(pointKind, through)}`
        : monthly
          ? `${name} by today`
          : null;
  const chipText = difference
    ? `Spent ${formatNet(cmp.current[index] ?? cmp.spentCents)}`
    : chip
      ? `${chip.amount} vs ${hover === null && referenceLabel ? versusName(referenceLabel) : versus}`
      : `vs ${versus}`;
  const showChip = !upcoming && hasReference && (difference || chip !== null);
  const curve =
    hasReference && monthly && projectedVisible(through) && figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const projectedCents =
    curve === null
      ? null
      : chart === "band"
        ? projectedSpendCents(snapshot, month, today)
        : projectedFlexibleCents(snapshot, month, today, to, historyFrom);
  const projection = curve && projectedCents !== null ? landedAt(curve, projectedCents) : curve;
  const gap = gapSeries(cmp.current, cmp.reference, false).line;
  const shown = difference
    ? formatSigned(gap[index] ?? 0)
    : formatNet(cmp.current[index] ?? cmp.spentCents);
  const leadLabel = difference
    ? `Against ${versus}`
    : chart === "band"
      ? "Spent"
      : "Flexible spent";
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
        {showChip ? (
          <span
            className={`chip compare-chip ${!difference && chip && chip.tone !== "neutral" ? chip.tone : ""}`}
          >
            {!difference && chip ? (
              <>
                {chip.arrow === "down" ? (
                  <ArrowDown size={14} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />
                )}
                <span className="sr">{chip.arrow === "down" ? "Down" : "Up"}</span>
              </>
            ) : null}
            {chipText}
          </span>
        ) : null}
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
            first={firstDataIndex(period, historyFrom)}
          />
          <SpendingKey
            chart={chart}
            name={name}
            projected={projection !== null}
            hasReference={hasReference}
          />
        </div>
        <SpendingSide
          referenceLabel={referenceLabel}
          referenceCents={cmp.referenceToDateCents}
          projectedLabel={chart === "band" ? "Projected total" : "Projected flexible"}
          projectedCents={projectedCents}
          flexibleCents={chart === "band" && monthly ? flexibleCents : null}
          bills={monthly && !upcoming && !past ? billsPaid(snapshot, month, today) : null}
        />
      </div>
      <div className="hero-stats">
        {monthly && !past ? (
          <>
            <Figure
              label="Bills left"
              value={formatDollars(billsLeftCents(snapshot, month, today))}
            />
            {upcoming ? null : <Figure label="Days left" value={String(figures.daysLeft)} />}
          </>
        ) : null}
      </div>
      <Breakdown slices={periodBreakdown(snapshot, period.start, period.end)} />
      <CalendarSection />
    </section>
  );
};
