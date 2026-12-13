import type { BreakdownSlice } from "@finances/core";
import { formatDollars } from "@finances/core";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { breakdownHref } from "../../lib/countedList.ts";
import { signed } from "../../lib/format.ts";
import { tintFor } from "../../lib/hero.ts";
import { budgetMonth } from "../../lib/periodView.ts";

const Amount = ({ cents }: { cents: number }) =>
  cents < 0 ? (
    <span className="num amount pos">{signed(-cents, formatDollars)}</span>
  ) : (
    <span className="num amount">{formatDollars(cents)}</span>
  );

export const Breakdown = ({ slices }: { slices: BreakdownSlice[] }) => {
  const [period] = usePeriod();
  const [open, setOpen] = useState(false);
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
              <button
                type="button"
                className="name more"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                {s.name}
                {open ? (
                  <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            )}
            <span className="bar-track" aria-hidden="true">
              {s.cents > 0 ? (
                <span
                  className="bar-fill"
                  style={{
                    width: `${(s.cents / peak) * 100}%`,
                    background: `color-mix(in srgb, var(--accent) ${tintFor(i, slices.length)}%, var(--surface))`,
                  }}
                />
              ) : null}
            </span>
            <Amount cents={s.cents} />
            {!s.categoryId && open && s.inside ? (
              <ul className="inside">
                {s.inside.map((c) => (
                  <li key={c.categoryId} data-category={c.name}>
                    <span className="mix-icon">
                      <CategoryIcon name={c.name} group={c.group} />
                    </span>
                    <a className="name" href={breakdownHref(month, c.categoryId ?? "")}>
                      {c.name}
                    </a>
                    <span className="bar-track" aria-hidden="true">
                      {c.cents > 0 ? (
                        <span
                          className="bar-fill"
                          style={{
                            width: `${(c.cents / peak) * 100}%`,
                            background: "color-mix(in srgb, var(--accent) 30%, var(--surface))",
                          }}
                        />
                      ) : null}
                    </span>
                    <Amount cents={c.cents} />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
};
