import {
  budgetRows,
  compareAvailability,
  comparePace,
  formatDollars,
  heroFigures,
  monthOf,
} from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Chip } from "../../components/Chip.tsx";
import { HoverChart } from "../../components/HoverChart.tsx";
import { MonthStepper } from "../../components/MonthStepper.tsx";
import { Select } from "../../components/Select.tsx";
import { SyncPill } from "../../components/SyncPill.tsx";
import { useData } from "../../data.tsx";
import { useCompareMode } from "../../hooks/useCompareMode.ts";
import { breakdownRows } from "../../lib/breakdownRows.ts";
import {
  COMPARE_OPTIONS,
  compareDates,
  referenceName,
  referencePoint,
  xLabel,
} from "../../lib/compare.ts";
import { monthName } from "../../lib/dates.ts";
import { heroChip, heroDay, projectedVisible, tintFor } from "../../lib/hero.ts";
import { setParams, useLocation } from "../../router.ts";
import { NeedsBanner } from "./NeedsBanner.tsx";

const ROWS = 8;

const Figure = ({ label, value, small }: { label: string; value: string; small?: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">
      {value}
      {small ? <small> / {small}</small> : null}
    </div>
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
  const { current, reference } = compareDates(mode, day, cmp);
  const name = referenceName(mode, cmp.referenceLabel);
  const hasReference = cmp.referenceTotalCents > 0;
  const chip = hasReference ? heroChip(cmp.deltaCents) : null;
  const versus = /^(Usual|Last)/.test(name) ? name.toLowerCase() : name;
  const monthly = mode !== "week" && mode !== "year";
  const rows = breakdownRows(budgetRows(snapshot, month, today), snapshot.categories).slice(
    0,
    ROWS,
  );
  return (
    <section className="hero" aria-label="Spending pace">
      <header className="page-head hero-head">
        <h1 tabIndex={-1}>{monthName(month)}</h1>
        <MonthStepper
          month={month}
          onChange={(m) => {
            const next = new URLSearchParams(params);
            next.set("m", m);
            setParams(next, "push");
          }}
        />
        <span className="hero-sync">
          <SyncPill />
        </span>
      </header>
      <NeedsBanner />
      <div className="hero-grid">
        <div className="hero-figures">
          <div className="label">Spent</div>
          <h2 className="hero-number num">{formatDollars(cmp.spentCents)}</h2>
          <Select
            label="Compare"
            value={mode}
            options={COMPARE_OPTIONS.map((o) => ({ ...o, disabled: !available[o.value] }))}
            onChange={(v) => setMode(v as typeof mode)}
            className="compare"
            triggerContent={
              <span className={`chip compare-chip ${chip?.tone ?? ""}`}>
                {chip ? (
                  <span aria-hidden="true">{chip.arrow === "down" ? "\u2193" : "\u2191"}</span>
                ) : null}
                {chip ? `${chip.amount} vs ${versus}` : `vs ${versus}`}
              </span>
            }
          />
          <div className="hero-stats">
            {hasReference ? (
              <Figure
                label={`${name} by ${referencePoint(mode, day)}`}
                value={formatDollars(cmp.referenceToDateCents)}
              />
            ) : null}
            {monthly ? (
              <Figure label="Flex left" value={formatDollars(figures.flexLeftCents)} />
            ) : null}
            {monthly ? <Figure label="Days left" value={String(figures.daysLeft)} /> : null}
            {hasReference && monthly && projectedVisible(day) ? (
              <Figure
                label="Projected"
                value={formatDollars(figures.projectedCents)}
                small={formatDollars(cmp.referenceTotalCents)}
              />
            ) : null}
          </div>
        </div>
        <div className="hero-chart">
          <HoverChart
            series={current}
            reference={hasReference ? reference : []}
            label={`Spent and ${name}`}
            zeroBased
            referenceLabel={name}
            xFormat={xLabel(cmp.xLabels)}
            ticks={mode === "week" ? 7 : mode === "year" ? 6 : undefined}
            hero={{
              tone: chip?.tone ?? null,
              endLabel: `${name} ${formatDollars(cmp.referenceTotalCents)}`,
            }}
          />
        </div>
      </div>
      {figures.breakdown.length > 0 ? (
        <div className="hero-mix">
          <div className="row-between">
            <div className="label">Breakdown</div>
            <a href="#/budget">All</a>
          </div>
          <div className="mix-bar" role="img" aria-label="Spending by category">
            {figures.breakdown.map((s, i) => (
              <span
                key={s.categoryId ?? "other"}
                className="mix-seg"
                style={{
                  flexGrow: s.cents,
                  background: `color-mix(in srgb, var(--accent) ${tintFor(i, figures.breakdown.length)}%, var(--surface))`,
                }}
              />
            ))}
          </div>
          <ul className="mix-rows">
            {rows.map((r) => (
              <li key={r.id} data-category={r.name}>
                <span className="mix-icon">
                  <CategoryIcon name={r.name} group={r.group} />
                </span>
                <div className="grow">
                  <div className="row-between">
                    <span>{r.name}</span>
                    <span className="num nowrap">
                      {formatDollars(r.spentCents)}
                      {r.capCents === null ? null : (
                        <small className="muted"> / {formatDollars(r.capCents)}</small>
                      )}
                    </span>
                  </div>
                  {r.fillPct === null ? null : (
                    <div className="bar" role="presentation">
                      <div className={`fill ${r.tone}`} style={{ width: `${r.fillPct * 100}%` }} />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
};
