import { breakdownView, periodCompareAvailability } from "@finances/core";
import { heroAt, heroModel } from "@finances/views/overview/hero";
import { memo, useState } from "react";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { useSpendingChoice } from "../../hooks/useSpendingChoice.ts";
import { shownFormat, viewOptions } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";
import { Customize } from "./Customize.tsx";
import { Strip } from "./Strip.tsx";
import { BillsBlock, FlexibleBar } from "./StripBlocks.tsx";

// Takes no props, so it re-renders only for what it reads itself: a drawer opening over the
// screen changes the location and must not rebuild every figure on the page.
export const Hero = memo(() => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const snapshot = coreSnapshot(webSnapshot);
  const [period] = usePeriod();
  const available = periodCompareAvailability(snapshot, period, today, historyFrom);
  const { chart: picked, to, setChart, setTo, error } = useSpendingChoice(available);
  const money = shownFormat();
  const model = heroModel(snapshot, period, today, { to, picked, historyFrom, money });
  const { strip, cmp, name, versus, upcoming, chart, difference } = model;
  const [hovered, setHovered] = useState<number | null>(null);
  const { hover, label: leadLabel, value: shown, moneyIn } = heroAt(money, model, hovered);
  const breakdown = (
    <Breakdown view={breakdownView(snapshot, period.start, period.end, viewOptions())} />
  );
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
      <PaceChart
        current={cmp.current}
        reference={model.reference}
        projection={model.projection}
        period={period}
        hover={hover}
        onHover={setHovered}
        referenceName={name}
        versus={versus}
        label={`Spent and ${name}`}
        chart={chart}
        first={model.first}
        planCents={model.planCents}
      />
      {period.kind === "year" ? (
        <div className="spend-lower solo">{breakdown}</div>
      ) : (
        <CalendarSection lower={breakdown} />
      )}
    </section>
  );
});
