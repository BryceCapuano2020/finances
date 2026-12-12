import { Bell, ChevronDown, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useData } from "../../data.tsx";
import { reviewCount } from "../../lib/groupByDay.ts";
import { insightRow } from "../../lib/insightRow.ts";
import { bannerLabels, needsYou } from "../../lib/needsYou.ts";
import { upcoming } from "../../lib/recurring.ts";

const BILL_DAYS = 7;

export const NeedsBanner = () => {
  const { snapshot, plaidItems, today, insights, dismissInsight } = useData();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const items = needsYou({
    unreviewed: reviewCount(snapshot.transactions),
    brokenBanks: plaidItems.filter((i) => i.error).map((i) => i.institutionName),
    dueSoon: upcoming(snapshot.recurring, today, BILL_DAYS, snapshot.categories).filter(
      (u) => !u.income,
    ),
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);
  if (items.length === 0 && insights.length === 0) return null;
  const broken = items.some((i) => i.broken);
  const total = items.reduce((sum, i) => sum + i.count, 0) + insights.length;
  return (
    <div className={`banner ${broken ? "broken" : ""}`} ref={root}>
      <button
        type="button"
        ref={toggle}
        className="banner-bar"
        aria-expanded={open}
        aria-controls="banner-panel"
        onClick={() => setOpen(!open)}
      >
        <Bell size={16} strokeWidth={1.75} aria-hidden="true" />
        <span className="num banner-total">{total}</span>
        <span className="banner-labels">
          {[
            ...bannerLabels(items),
            ...(insights.length > 0 ? [`${insights.length} insights`] : []),
          ].map((l) => (
            <span key={l}>{l}</span>
          ))}
        </span>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className="banner-chev" />
      </button>
      {open ? (
        <section id="banner-panel" className="banner-panel" aria-label="Needs you">
          <ul>
            {items.map((i) => (
              <li key={i.key}>
                <a href={i.href} onClick={() => setOpen(false)}>
                  <span className="num count">{i.count}</span>
                  <span className="grow">{i.label}</span>
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </a>
              </li>
            ))}
            {insights.map((i) => {
              const row = insightRow(i, snapshot.categories);
              return (
                <li key={i.key} className="insight-row">
                  <div className="grow">
                    <div className="label">{row.label}</div>
                    <div className="num fig">{row.number}</div>
                  </div>
                  <button
                    type="button"
                    className="btn ghost"
                    aria-label={`Dismiss ${row.label}`}
                    onClick={() => dismissInsight(i.key)}
                  >
                    <X size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
