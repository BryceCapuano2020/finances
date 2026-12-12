import type { BreakdownSlice } from "@finances/core";
import { formatDollars } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { breakdownHref } from "../../lib/countedList.ts";
import { tintFor } from "../../lib/hero.ts";
import { budgetMonth } from "../../lib/periodView.ts";

export const Breakdown = ({ slices }: { slices: BreakdownSlice[] }) => {
  const [period] = usePeriod();
  if (slices.length === 0) return null;
  const month = budgetMonth(period);
  const total = slices.reduce((sum, s) => sum + s.cents, 0);
  const peak = Math.max(1, ...slices.map((s) => s.cents));
  return (
    <section className="breakdown" aria-label="Breakdown">
      <div className="row-between">
        <h2>Breakdown</h2>
        <span className="num total">{formatDollars(total)}</span>
      </div>
      <ul>
        {slices.map((s, i) => (
          <li
            key={s.categoryId ?? "other"}
            data-category={s.name}
            style={s.categoryId ? { position: "relative" } : undefined}
          >
            <span className="mix-icon">
              <CategoryIcon name={s.name} group={s.group} />
            </span>
            {s.categoryId ? (
              <a className="name" href={breakdownHref(month, s.categoryId)}>
                {s.name}
                <span aria-hidden="true" style={{ position: "absolute", inset: 0 }} />
              </a>
            ) : (
              <span className="name">{s.name}</span>
            )}
            <span className="bar-track" aria-hidden="true">
              <span
                className="bar-fill"
                style={{
                  width: `${(s.cents / peak) * 100}%`,
                  background: `color-mix(in srgb, var(--accent) ${tintFor(i, slices.length)}%, var(--surface))`,
                }}
              />
            </span>
            <span className="num amount">{formatDollars(s.cents)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};
