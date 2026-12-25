import { monthOf, periodOf, yearView } from "@finances/core";
import { yearFigures } from "@finances/views/overview/year";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo } from "react";
import { MonthBars } from "../../charts/MonthBars.tsx";
import { useData } from "../../data.tsx";
import { usePeriod, usePeriodLimits } from "../../hooks/usePeriod.ts";
import { shownFormat, viewOptions } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { changeRows, yearBars } from "../../lib/yearSection.ts";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const YearSection = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const [period, setPeriod] = usePeriod();
  const limits = usePeriodLimits();
  const { whole } = viewOptions();
  const snapshot = coreSnapshot(webSnapshot);
  const year = Number(period.start.slice(0, 4));
  const selected = period.kind === "month" ? monthOf(period.start) : undefined;
  const view = useMemo(
    () => yearView(snapshot, year, today, historyFrom, selected, { whole }),
    [snapshot, year, today, historyFrom, selected, whole],
  );
  const rows = changeRows(view.changes);
  return (
    <section className="year-section" aria-label="Year">
      <h2>{year}</h2>
      <div className="year-figs">
        {yearFigures(shownFormat(), view, period.kind === "year").map((f) => (
          <Figure key={f.label} {...f} />
        ))}
      </div>
      <MonthBars
        bars={yearBars(view.months, view.dataFrom)}
        avgCents={view.avgKnown ? view.avgCents : null}
        current={monthOf(today).startsWith(String(year)) ? monthOf(today) : undefined}
        projectedCents={view.avgCents}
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
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td className="num">{r.value}</td>
                <td>
                  <span className="chip compare-chip">
                    {r.arrow === "down" ? (
                      <ArrowDown size={14} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />
                    )}
                    <span className="sr">{r.arrow === "down" ? "Down" : "Up"} </span>
                    {r.chip}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
};
