import {
  breakdownView,
  heroFigures,
  landedCurve,
  overviewStrip,
  periodCompareAvailability,
  projectedCurve,
  projectedFlexibleCents,
} from "@finances/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { useSpendingChoice } from "../../hooks/useSpendingChoice.ts";
import { referenceName, referencePoint, versusName } from "../../lib/compare.ts";
import { formatDollars, formatNet, formatSigned, viewOptions } from "../../lib/format.ts";
import { heroChip, heroGap, projectedVisible, spendingView } from "../../lib/hero.ts";
import { firstDataIndex } from "../../lib/heroHover.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { budgetMonth, periodThrough } from "../../lib/periodView.ts";
import { overLabel } from "../../lib/planView.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";
import { Customize } from "./Customize.tsx";
import { Strip, StripFigure } from "./Strip.tsx";

const NetWorthChip = ({ cents }: { cents: number | null }) => {
  if (cents === null || formatDollars(cents) === "$0") return null;
  const up = cents > 0;
  return (
    <span className="chip nw-chip">
      {up ? (
        <ArrowUp size={12} strokeWidth={2} aria-hidden="true" />
      ) : (
        <ArrowDown size={12} strokeWidth={2} aria-hidden="true" />
      )}
      <span className="sr">{up ? "Up" : "Down"} since last month</span>
      <span aria-hidden="true">{formatDollars(cents)}</span>
    </span>
  );
};

// Takes no props, so it re-renders only for what it reads itself: a drawer opening over the
// screen changes the location and must not rebuild every figure on the page.
export const Hero = memo(() => {
  const { snapshot: webSnapshot, today, historyFrom, netWorth } = useData();
  const snapshot = coreSnapshot(webSnapshot);
  const [period] = usePeriod();
  const month = budgetMonth(period);
  const figures = heroFigures(snapshot, month, today);
  const strip = overviewStrip(snapshot, period, today, netWorth, viewOptions());
  const available = periodCompareAvailability(snapshot, period, today, historyFrom);
  const { chart: picked, to, setChart, setTo, error } = useSpendingChoice(available);
  const cmp = spendingView(snapshot, period, today, to, historyFrom);
  const name = referenceName(to, cmp.referenceLabel, period.kind);
  const versus = versusName(name);
  const hasReference = cmp.referenceComplete;
  const upcoming = period.start > today;
  const chart = hasReference ? picked : picked === "difference" ? "flexible" : picked;
  const difference = chart === "difference";
  const through = periodThrough(period, today);
  const monthly = period.kind === "month";
  const length = Math.max(cmp.reference.length, cmp.current.length, 2);
  const todayIndex = cmp.current.length - 1;
  const [hovered, setHovered] = useState<number | null>(null);
  const hover = hovered !== null && hovered < length ? hovered : null;
  const index = Math.min(hover ?? todayIndex, todayIndex);
  const gapAt = heroGap(cmp.current[index] ?? 0, cmp.reference[index] ?? 0);
  const chip = hasReference
    ? heroChip(gapAt, to === "usual" ? (cmp.reference[index] ?? 0) : undefined)
    : null;
  const pointKind = period.kind === "week" || period.kind === "year" ? period.kind : null;
  const referenceLabel =
    !hasReference || upcoming || cmp.referenceToDateIsTotal
      ? null
      : pointKind
        ? `${name} by ${referencePoint(pointKind, through)}`
        : monthly
          ? `${name} by today`
          : null;
  const spokenVersus = hover === null && referenceLabel ? versusName(referenceLabel) : versus;
  const showChip = !upcoming && hasReference && (difference || chip !== null);
  const curve =
    hasReference && monthly && projectedVisible(through) && figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const projectedCents =
    curve === null ? null : projectedFlexibleCents(snapshot, month, today, to, historyFrom);
  const projection = curve && projectedCents !== null ? landedCurve(curve, projectedCents) : curve;
  const moneyIn = !difference && (cmp.current[index] ?? cmp.spentCents) < 0;
  const shown = difference ? formatSigned(gapAt) : formatNet(cmp.current[index] ?? cmp.spentCents);
  const leadLabel = difference ? `Against ${versus}` : "Flexible spent";
  const breakdown = (
    <Breakdown view={breakdownView(snapshot, period.start, period.end, viewOptions())} />
  );
  const planLeft = strip.planLeftCents;
  const planned = monthly && figures.flexPlanCents > 0;
  return (
    <section className="hero" aria-label="Spending pace">
      <Strip
        lead={
          <>
            <div className="label">
              {leadLabel}
              {upcoming ? <span className="tag quiet">Upcoming</span> : null}
            </div>
            <div className="hero-line">
              <h2 className={`hero-number num ${moneyIn ? "pos" : ""}`}>{shown}</h2>
              {showChip ? (
                !difference && chip ? (
                  <CompareChip chip={chip} versus={spokenVersus} />
                ) : (
                  <span className="chip compare-chip">
                    Spent {formatNet(cmp.current[index] ?? cmp.spentCents)}
                  </span>
                )
              ) : null}
            </div>
          </>
        }
      >
        {planLeft === null ? null : (
          <StripFigure
            label="Plan left"
            value={planLeft < 0 ? overLabel(-planLeft) : formatDollars(planLeft)}
          />
        )}
        {strip.billsLeftCents === null ? null : (
          <StripFigure label="Bills left" value={formatDollars(strip.billsLeftCents)} />
        )}
        {strip.daysLeft === null ? null : (
          <StripFigure label="Days left" value={String(strip.daysLeft)} />
        )}
        {strip.netWorthCents === null ? null : (
          <StripFigure
            label="Net worth"
            value={formatDollars(strip.netWorthCents)}
            chip={<NetWorthChip cents={strip.netWorthChangeCents} />}
          />
        )}
        {strip.reviewLabel === null ? null : (
          <StripFigure label="To review" value={strip.reviewLabel} href="#/review" tone="accent" />
        )}
        <Customize
          kind={period.kind}
          chart={picked}
          to={to}
          available={available}
          onChart={setChart}
          onTo={setTo}
        />
      </Strip>
      <ErrorText message={error} />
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
        first={firstDataIndex(
          period,
          period.kind === "year" ? (snapshot.older?.firstDate ?? historyFrom) : historyFrom,
        )}
        planCents={planned ? figures.flexPlanCents : null}
      />
      {period.kind === "year" ? (
        <div className="spend-lower solo">{breakdown}</div>
      ) : (
        <CalendarSection lower={breakdown} />
      )}
    </section>
  );
});
