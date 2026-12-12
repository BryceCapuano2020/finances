import {
  budgetFor,
  countedSpending,
  formatDollars,
  heroFigures,
  monthOf,
  spendingPace,
} from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Chip } from "../../components/Chip.tsx";
import { HoverChart } from "../../components/HoverChart.tsx";
import { MonthStepper } from "../../components/MonthStepper.tsx";
import { SyncPill } from "../../components/SyncPill.tsx";
import { useData } from "../../data.tsx";
import { breakdownRows } from "../../lib/breakdownRows.ts";
import { budgetSections } from "../../lib/budget.ts";
import { monthName, shortDate } from "../../lib/dates.ts";
import { heroChip, heroDay, projectedVisible, tintFor } from "../../lib/hero.ts";
import { paceSeries } from "../../lib/pace.ts";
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
  const { current, average } = paceSeries(spendingPace(snapshot, day), month);
  const hasUsual = figures.usualTotalCents > 0;
  const chip = hasUsual ? heroChip(figures.deltaCents) : null;
  const rows = breakdownRows(
    budgetSections(
      month,
      snapshot.categories,
      budgetFor(snapshot, month),
      countedSpending(snapshot, month),
    ).flatMap((section) => section.rows),
  ).slice(0, ROWS);
  return (
    <section className="hero" aria-label="Spending pace">
      <header className="page-head hero-head">
        <h1 tabIndex={-1}>{monthName(month)}</h1>
        <MonthStepper
          month={month}
          onChange={(m) => setParams(new URLSearchParams({ m }), "push")}
        />
        <span className="hero-sync">
          <SyncPill />
        </span>
      </header>
      <NeedsBanner />
      <div className="hero-grid">
        <div className="hero-figures">
          <div className="label">Spent</div>
          <h2 className="hero-number num">{formatDollars(figures.spentCents)}</h2>
          {chip ? (
            <Chip tone={chip.tone}>
              <span aria-hidden="true">{chip.arrow === "down" ? "↓" : "↑"}</span>
              {chip.amount} vs usual
            </Chip>
          ) : null}
          <div className="hero-stats">
            {hasUsual ? (
              <Figure
                label={`Usual by ${shortDate(day)}`}
                value={formatDollars(figures.usualToDateCents)}
              />
            ) : null}
            <Figure label="Flex left" value={formatDollars(figures.flexLeftCents)} />
            <Figure label="Days left" value={String(figures.daysLeft)} />
            {hasUsual && projectedVisible(day) ? (
              <Figure
                label="Projected"
                value={formatDollars(figures.projectedCents)}
                small={formatDollars(figures.usualTotalCents)}
              />
            ) : null}
          </div>
        </div>
        <div className="hero-chart">
          <HoverChart
            series={current}
            reference={hasUsual ? average : []}
            label="Spent this month and the usual"
            zeroBased
            hero={{
              tone: chip?.tone ?? null,
              endLabel: `Usual ${formatDollars(figures.usualTotalCents)}`,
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
