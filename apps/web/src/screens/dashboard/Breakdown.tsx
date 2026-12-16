import type { BreakdownSlice, Transaction } from "@finances/core";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { CategoryTrend } from "../../components/CategoryTrend.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { formatNet, formatSigned, rowsToTotal } from "../../lib/format.ts";
import { tintFor } from "../../lib/hero.ts";
import { brandTransactions } from "../../lib/merchant.ts";
import { budgetMonth } from "../../lib/periodView.ts";
import { TxTitle } from "../transactions/TxTitle.tsx";

const Amount = ({ cents }: { cents: number }) => (
  <span className={`num amount ${cents < 0 ? "pos" : ""}`}>{formatNet(cents)}</span>
);

const Rows = ({ rows, total }: { rows: Transaction[]; total: number }) => {
  const spent = rowsToTotal(
    rows.map((t) => -t.amountCents),
    total,
  );
  return (
    <ul className="inside">
      {brandTransactions(rows).map((t, i) => (
        <li key={t.id}>
          <TransactionLink id={t.id}>
            <TxTitle tx={t} className="grow" />
            <span className={`num ${t.amountCents > 0 ? "pos" : ""}`}>
              {formatSigned(-(spent[i] ?? -t.amountCents))}
            </span>
          </TransactionLink>
        </li>
      ))}
    </ul>
  );
};

export const Breakdown = ({ slices }: { slices: BreakdownSlice[] }) => {
  const [period] = usePeriod();
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  if (slices.length === 0) return null;
  const month = budgetMonth(period);
  const total = slices.reduce((sum, s) => sum + s.cents, 0);
  const peak = Math.max(1, ...slices.map((s) => s.cents));
  const byAmount = [...slices].sort((a, b) => b.cents - a.cents);
  return (
    <section className="breakdown" aria-label="Breakdown">
      <div className="row-between">
        <h2>Breakdown</h2>
        <span className="num total">{formatNet(total)}</span>
      </div>
      <ul>
        {slices.map((s, i) => {
          const key = s.categoryId ?? "other";
          const open = openKeys.includes(key);
          return (
            <li
              key={s.categoryId ?? "other"}
              data-category={s.name}
              style={s.categoryId ? { position: "relative" } : undefined}
            >
              <span className="mix-icon">
                <CategoryIcon name={s.name} group={s.group} />
              </span>
              {s.categoryId ? (
                <CategoryTrend id={s.categoryId} name={s.name} month={month}>
                  <CategoryLink className="name" id={s.categoryId} month={month}>
                    {s.name}
                    <span aria-hidden="true" style={{ position: "absolute", inset: 0 }} />
                  </CategoryLink>
                </CategoryTrend>
              ) : (
                <button
                  type="button"
                  className="name more"
                  aria-expanded={open}
                  onClick={() =>
                    setOpenKeys(open ? openKeys.filter((k) => k !== key) : [...openKeys, key])
                  }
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
                      background: `color-mix(in srgb, var(--accent) ${tintFor(byAmount.indexOf(s), slices.length)}%, var(--surface))`,
                    }}
                  />
                ) : null}
              </span>
              <Amount cents={s.cents} />
              {!s.categoryId && s.rows ? (
                <Reveal open={open}>
                  <Rows rows={s.rows} total={s.cents} />
                </Reveal>
              ) : null}
              {!s.categoryId && s.inside ? (
                <Reveal open={open}>
                  <ul className="inside">
                    {s.inside.map((c) => (
                      <li key={c.categoryId} data-category={c.name}>
                        <span className="mix-icon">
                          <CategoryIcon name={c.name} group={c.group} />
                        </span>
                        {c.rows ? (
                          <span className="name">{c.name}</span>
                        ) : (
                          <CategoryLink className="name" id={c.categoryId ?? ""} month={month}>
                            {c.name}
                          </CategoryLink>
                        )}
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
                        {c.rows ? <Rows rows={c.rows} total={c.cents} /> : null}
                      </li>
                    ))}
                  </ul>
                </Reveal>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
