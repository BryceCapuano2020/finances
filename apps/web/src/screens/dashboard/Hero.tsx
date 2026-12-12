import { formatDollars, heroFigures, monthOf, spendingPace } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Chip } from "../../components/Chip.tsx";
import { HoverChart } from "../../components/HoverChart.tsx";
import { MonthStepper } from "../../components/MonthStepper.tsx";
import { PageHead } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { monthName, shortDate } from "../../lib/dates.ts";
import { heroChip, heroDay, tintFor } from "../../lib/hero.ts";
import { paceSeries } from "../../lib/pace.ts";
import { setParams, useLocation } from "../../router.ts";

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
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  const total = figures.breakdown.reduce((sum, s) => sum + s.cents, 0);
  return (
    <section className="hero" aria-label="Spending pace">
      <PageHead title={monthName(month)}>
        <MonthStepper
          month={month}
          onChange={(m) => setParams(new URLSearchParams({ m }), "push")}
        />
      </PageHead>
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
            {hasUsual ? (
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
          <div className="label">Where it went</div>
          <div className="mix-bar" role="img" aria-label="Spending by category">
            {figures.breakdown.map((s, i) => (
              <span
                key={s.categoryId ?? "other"}
                className="mix-seg"
                style={{
                  flexGrow: s.cents,
                  background: `color-mix(in srgb, var(--accent) ${tintFor(i, figures.breakdown.length)}%, var(--surface))`,
                }}
                data-share={Math.round((s.cents / (total || 1)) * 100)}
              />
            ))}
          </div>
          <ul className="mix-legend">
            {figures.breakdown.map((s) => (
              <li key={s.categoryId ?? "other"}>
                <span className="mix-icon">
                  <CategoryIcon
                    name={s.name}
                    group={byId.get(s.categoryId ?? "")?.group ?? s.group}
                  />
                </span>
                <span>{s.name}</span>
                <span className="num muted">{formatDollars(s.cents)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
};
