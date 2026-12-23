import {
  breakdownView,
  heroFigures,
  landedCurve,
  longerStart,
  overviewStrip,
  periodCompareAvailability,
  projectedCurve,
  projectedFlexibleCents,
  usualLacksRows,
} from "@finances/core";
import { memo, useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PlaceSkeleton } from "../../components/Skeleton.tsx";
import { useData } from "../../data.tsx";
import { useLongerSnapshot } from "../../hooks/useLongerSnapshot.ts";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { useSpendingChoice } from "../../hooks/useSpendingChoice.ts";
import { referenceName, versusName } from "../../lib/compare.ts";
import { formatNet, formatSigned, viewOptions } from "../../lib/format.ts";
import { heroGap, projectedVisible, spendingReserve, spendingView } from "../../lib/hero.ts";
import { firstDataIndex } from "../../lib/heroHover.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { budgetMonth, periodThrough } from "../../lib/periodView.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";
import { Customize } from "./Customize.tsx";
import { Strip } from "./Strip.tsx";
import { BillsBlock, FlexibleBar } from "./StripBlocks.tsx";

const CHART_HEIGHT = 244;

// Takes no props, so it re-renders only for what it reads itself: a drawer opening over the
// screen changes the location and must not rebuild every figure on the page.
export const Hero = memo(() => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const snapshot = coreSnapshot(webSnapshot);
  const [period] = usePeriod();
  const month = budgetMonth(period);
  const figures = heroFigures(snapshot, month, today);
  const strip = overviewStrip(snapshot, period, today, viewOptions());
  const lacking = usualLacksRows(snapshot, period);
  const { longer, loading, failed } = useLongerSnapshot(lacking);
  const compared = longer ? coreSnapshot(longer) : snapshot;
  const since = longer ? longerStart(today) : historyFrom;
  const available = periodCompareAvailability(compared, period, today, since);
  const { chart: picked, to, wanted, setChart, setTo, error } = useSpendingChoice(available);
  const reserveCents = lacking ? spendingReserve(snapshot, period, wanted) : null;
  const cmp = spendingView(compared, period, today, to, since);
  const name = referenceName(to, cmp.referenceLabel, period.kind);
  const versus = versusName(name);
  const hasReference = cmp.referenceComplete && !loading && !failed;
  const upcoming = period.start > today;
  const chart = picked === "difference" && !hasReference && !loading ? "flexible" : picked;
  const difference = chart === "difference";
  const through = periodThrough(period, today);
  const monthly = period.kind === "month";
  const length = Math.max(cmp.reference.length, cmp.current.length, 2);
  const todayIndex = cmp.current.length - 1;
  const [hovered, setHovered] = useState<number | null>(null);
  const hover = hovered !== null && hovered < length ? hovered : null;
  const index = Math.min(hover ?? todayIndex, todayIndex);
  const gapAt = heroGap(cmp.current[index] ?? 0, cmp.reference[index] ?? 0);
  const curve =
    hasReference && monthly && projectedVisible(through) && figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const projectedCents =
    curve === null ? null : projectedFlexibleCents(snapshot, month, today, to, historyFrom);
  const projection = curve && projectedCents !== null ? landedCurve(curve, projectedCents) : curve;
  const moneyIn = !difference && (cmp.current[index] ?? cmp.spentCents) < 0;
  const waitingGap = difference && loading;
  const figure = difference ? formatSigned(gapAt) : formatNet(cmp.current[index] ?? cmp.spentCents);
  const shown = waitingGap ? "\u00a0" : figure;
  const leadLabel = difference ? `Against ${versus}` : "Flexible spending";
  const breakdown = (
    <Breakdown view={breakdownView(snapshot, period.start, period.end, viewOptions())} />
  );
  const planned = monthly && figures.flexPlanCents > 0;
  const flexible = difference ? null : strip.flexible;
  return (
    <section className="hero" aria-label="Spending pace">
      <Strip
        className="ov-strip"
        lead={
          <>
            <div className="label">
              {leadLabel}
              {upcoming ? <span className="tag quiet">Upcoming</span> : null}
            </div>
            <div className="hero-line">
              <h2 className={`hero-number num ${moneyIn ? "pos" : ""}`}>{shown}</h2>
              {flexible?.ofLabel ? <span className="hero-of num">{flexible.ofLabel}</span> : null}
            </div>
            {flexible ? <FlexibleBar block={flexible} /> : null}
          </>
        }
      >
        {strip.bills ? <BillsBlock block={strip.bills} /> : null}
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
      {waitingGap ? (
        <PlaceSkeleton height={CHART_HEIGHT} />
      ) : (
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
          reserveCents={reserveCents}
          note={failed ? "Could not load the average" : null}
        />
      )}
      {period.kind === "year" ? (
        <div className="spend-lower solo">{breakdown}</div>
      ) : (
        <CalendarSection lower={breakdown} />
      )}
    </section>
  );
});
