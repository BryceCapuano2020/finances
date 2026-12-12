import {
  billsLeftCents,
  compareAvailability,
  comparePace,
  formatDollars,
  heroFigures,
  monthOf,
} from "@finances/core";
import { PaceChart } from "../../charts/PaceChart.tsx";
import { MonthStepper } from "../../components/MonthStepper.tsx";
import { Select } from "../../components/Select.tsx";
import { SyncPill } from "../../components/SyncPill.tsx";
import { useData } from "../../data.tsx";
import { useCompareMode } from "../../hooks/useCompareMode.ts";
import { COMPARE_OPTIONS, referenceName, referencePoint } from "../../lib/compare.ts";
import { monthName } from "../../lib/dates.ts";
import { heroChip, heroDay, projectedVisible } from "../../lib/hero.ts";
import { setParams, useLocation } from "../../router.ts";
import { Breakdown } from "./Breakdown.tsx";
import { CalendarSection } from "./CalendarSection.tsx";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const Hero = () => {
  const { snapshot, today } = useData();
  const { params } = useLocation();
  const month = params.get("m") ?? monthOf(today);
  const day = heroDay(today, month);
  const figures = heroFigures(snapshot, month, today);
  const available = compareAvailability(snapshot, day);
  const [mode, setMode] = useCompareMode(available);
  const cmp = comparePace(snapshot, day, mode);
  const name = referenceName(mode, cmp.referenceLabel);
  const hasReference = cmp.referenceTotalCents > 0;
  const chip = hasReference ? heroChip(cmp.deltaCents) : null;
  const versus = /^(Usual|Last)/.test(name) ? name.toLowerCase() : name;
  const chipText = !chip
    ? `vs ${versus}`
    : mode === "usual"
      ? chip.amount
      : `${chip.amount} vs ${versus}`;
  const monthly = mode !== "week" && mode !== "year";
  const projected =
    hasReference && monthly && projectedVisible(day) && figures.daysLeft > 0
      ? figures.projectedCents
      : null;
  return (
    <section className="hero" aria-label="Spending pace">
      <header className="hero-head">
        <MonthStepper
          month={month}
          onChange={(m) => {
            const next = new URLSearchParams(params);
            next.set("m", m);
            setParams(next, "push");
          }}
          title={<h1 tabIndex={-1}>{monthName(month)}</h1>}
        />
        <span className="hero-sync">
          <SyncPill />
        </span>
      </header>
      <h2 className="hero-number num">{formatDollars(cmp.spentCents)}</h2>
      <Select
        label="Compare"
        value={mode}
        options={COMPARE_OPTIONS.map((o) => ({ ...o, disabled: !available[o.value] }))}
        onChange={(v) => setMode(v as typeof mode)}
        className="compare"
        triggerContent={
          <span className={`chip compare-chip ${chip?.tone ?? ""}`}>
            {chip ? <span aria-hidden="true">{chip.arrow === "down" ? "↓" : "↑"}</span> : null}
            {chipText}
          </span>
        }
      />
      <PaceChart
        current={cmp.current}
        reference={hasReference ? cmp.reference : []}
        projectedCents={projected}
        referenceName={name}
        label={`Spent and ${name}`}
      />
      <div className="hero-stats">
        {hasReference && !monthly ? (
          <Figure
            label={`${name} by ${referencePoint(mode, day)}`}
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
      <CalendarSection month={month} />
    </section>
  );
};
