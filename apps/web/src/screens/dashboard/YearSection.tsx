import { breakdownView, monthOf, periodOf } from "@finances/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo } from "react";
import { MonthBars } from "../../charts/MonthBars.tsx";
import { useData } from "../../data.tsx";
import { usePeriod, usePeriodLimits } from "../../hooks/usePeriod.ts";
import { monthLabel, monthName } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import {
  categoryChanges,
  lastYearSpan,
  priorYearCovered,
  yearMonths,
} from "../../lib/yearSection.ts";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

const EXACT = { whole: false };

export const YearSection = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const [period, setPeriod] = usePeriod();
  const limits = usePeriodLimits();
  const snapshot = coreSnapshot(webSnapshot);
  const year = Number(period.start.slice(0, 4));
  const selected = period.kind === "month" ? monthOf(period.start) : undefined;
  const data = useMemo(
    () => yearMonths(snapshot, year, today, historyFrom, selected),
    [snapshot, year, today, historyFrom, selected],
  );
  const span = lastYearSpan(year, today);
  const covered = priorYearCovered(snapshot, year, historyFrom);
  const rows = useMemo(
    () =>
      covered
        ? categoryChanges(
            breakdownView(snapshot, span.from, span.to, EXACT).slices,
            breakdownView(snapshot, span.priorFrom, span.priorTo, EXACT).slices,
          )
        : [],
    [snapshot, covered, span.from, span.to, span.priorFrom, span.priorTo],
  );
  return (
    <section className="year-section" aria-label="Year">
      <h2>{year}</h2>
      <div className="year-figs">
        {period.kind === "year" ? null : (
          <Figure label="Flexible spent" value={formatNet(data.totalCents)} />
        )}
        <Figure label="Avg month" value={formatNet(data.avgCents)} />
      </div>
      <MonthBars
        bars={data.months.map((m) => ({
          key: m.month,
          label: `${monthLabel(m.month)} ${formatNet(m.cents)}`,
          long: monthName(m.month).slice(0, 3),
          short: monthName(m.month).slice(0, 1),
          cents: m.cents,
        }))}
        avgCents={data.avgCents}
        current={monthOf(today).startsWith(String(year)) ? monthOf(today) : undefined}
        projectedCents={data.avgCents}
        selected={period.kind === "month" ? monthOf(period.start) : undefined}
        isOff={(month) => `${month}-31` < limits.first || `${month}-01` > limits.last}
        onPick={(month) => setPeriod(periodOf("month", `${month}-01`))}
      />
      {rows.length > 0 ? (
        <table className="year-changes">
          <caption className="sr">Biggest changes against last year</caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">{year}</th>
              <th scope="col">vs {year - 1}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const chip = heroChip(r.delta);
              return (
                <tr key={r.name}>
                  <th scope="row">{r.name}</th>
                  <td className="num">{formatDollars(r.cents)}</td>
                  <td>
                    {chip ? (
                      <span className="chip compare-chip">
                        {chip.arrow === "down" ? (
                          <ArrowDown size={14} strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />
                        )}
                        <span className="sr">{chip.arrow === "down" ? "Down" : "Up"} </span>
                        {chip.amount}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </section>
  );
};
