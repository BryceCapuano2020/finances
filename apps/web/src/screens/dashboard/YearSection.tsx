import { monthOf, periodBreakdown, periodOf } from "@finances/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { StripTip, type TipAnchor } from "../../components/StripTip.tsx";
import { useData } from "../../data.tsx";
import { usePeriod, usePeriodLimits } from "../../hooks/usePeriod.ts";
import { usePhone } from "../../hooks/usePhone.ts";
import { monthLabel, monthName } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { categoryChanges, lastYearSpan, yearMonths } from "../../lib/yearSection.ts";

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div className="hero-fig">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const YearSection = () => {
  const { snapshot: webSnapshot, today, historyFrom } = useData();
  const phone = usePhone();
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
  const rows = useMemo(
    () =>
      categoryChanges(
        periodBreakdown(snapshot, span.from, span.to),
        periodBreakdown(snapshot, span.priorFrom, span.priorTo),
      ),
    [snapshot, span.from, span.to, span.priorFrom, span.priorTo],
  );
  const [tip, setTip] = useState<{ text: string; anchor: TipAnchor } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, []);
  const peak = Math.max(1, data.avgCents, ...data.months.map((m) => m.cents));
  const show = (target: HTMLElement, text: string) => {
    const r = target.getBoundingClientRect();
    setTip({ text, anchor: { x: r.left + r.width / 2, y: r.top } });
  };

  return (
    <section className="year-section" aria-label="Year">
      <h2>{year}</h2>
      <div className="year-figs">
        {period.kind === "year" ? null : (
          <Figure label="Flexible spent" value={formatNet(data.totalCents)} />
        )}
        <Figure label="Avg month" value={formatNet(data.avgCents)} />
      </div>
      <div className="year-bars" ref={box} onPointerLeave={() => setTip(null)}>
        <div
          className="year-avg"
          style={{ bottom: `calc(var(--year-label) + var(--year-plot) * ${data.avgCents / peak})` }}
          aria-hidden="true"
        />
        {data.months.map((m) => {
          const label = `${monthLabel(m.month)} ${formatNet(m.cents)}`;
          const off = `${m.month}-31` < limits.first || `${m.month}-01` > limits.last;
          const selected = period.kind === "month" && period.start.startsWith(m.month);
          const over = m.cents > data.avgCents;
          const className = `year-bar ${selected ? "selected" : ""} ${over ? "over" : ""}`;
          if (phone)
            return (
              <div key={m.month} role="img" className={className} aria-label={label}>
                <span className="year-plot">
                  <span className="year-fill" style={{ height: `${(m.cents / peak) * 100}%` }} />
                </span>
                <span className="year-month" aria-hidden="true">
                  <span className="year-long">{monthName(m.month).slice(0, 3)}</span>
                  <span className="year-short">{monthName(m.month).slice(0, 1)}</span>
                </span>
              </div>
            );
          return (
            <button
              key={m.month}
              type="button"
              className={className}
              aria-label={label}
              aria-pressed={selected}
              disabled={off}
              onClick={() => setPeriod(periodOf("month", `${m.month}-01`))}
              onPointerEnter={(e) => show(e.currentTarget, label)}
              onFocus={(e) => {
                const target = e.currentTarget;
                requestAnimationFrame(() => show(target, label));
              }}
              onBlur={() => setTip(null)}
            >
              <span className="year-plot">
                <span className="year-fill" style={{ height: `${(m.cents / peak) * 100}%` }} />
              </span>
              <span className="year-month" aria-hidden="true">
                <span className="year-long">{monthName(m.month).slice(0, 3)}</span>
                <span className="year-short">{monthName(m.month).slice(0, 1)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {tip && box.current ? (
        <StripTip
          text={tip.text}
          anchor={tip.anchor}
          bounds={box.current.getBoundingClientRect()}
        />
      ) : null}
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
