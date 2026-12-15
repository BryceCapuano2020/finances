import {
  type Category,
  merchantMonthly,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  monthOf,
} from "@finances/core";
import { CalendarDays, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { type BarDatum, MonthBars } from "../../charts/MonthBars.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { Empty, PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useData } from "../../data.tsx";
import { useActivity } from "../../hooks/useActivity.ts";
import { monthLabel, shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { ruleHref, transactionHref } from "../../lib/hashRoute.ts";
import { heroChip } from "../../lib/hero.ts";
import {
  coreSnapshot,
  coreTransactions,
  displayName,
  type Transaction,
} from "../../lib/merchant.ts";

import { merchantTransactions } from "../../lib/objectData.ts";
import { ruleMatches } from "../../lib/rules.ts";
import { thenView, whenView } from "../../lib/ruleView.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { useLocation } from "../../router.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const monthBars = (
  core: ReturnType<typeof coreTransactions>,
  name: string,
  asOf: string,
): BarDatum[] =>
  merchantMonthly(core, name, asOf).map((m) => ({
    key: m.month,
    label: `${monthLabel(m.month)} ${formatDollars(m.cents)}`,
    long: monthLabel(m.month).slice(0, 3),
    short: monthLabel(m.month).slice(0, 1),
    cents: m.cents,
  }));

const weekdayBars = (
  core: ReturnType<typeof coreTransactions>,
  name: string,
  asOf: string,
): BarDatum[] =>
  merchantWeekday(core, name, asOf).map((d) => ({
    key: String(d.weekday),
    label: `${WEEKDAY_NAMES[d.weekday] ?? ""} ${formatDollars(d.cents)}`,
    long: (WEEKDAY_NAMES[d.weekday] ?? "").slice(0, 3),
    short: (WEEKDAY_NAMES[d.weekday] ?? "").slice(0, 1),
    cents: d.cents,
  }));

const TxRowLink = ({
  tx,
  category,
  attr = "data-tx-link",
}: {
  tx: Transaction;
  category: Category | undefined;
  attr?: string;
}) => {
  const { allAccounts } = useData();
  const amount = txAmount(tx, category, false);
  return (
    <a className="obj-row" href={transactionHref(tx.id)} {...{ [attr]: tx.id }}>
      <span className="obj-row-main">
        <span>{displayName(tx, allAccounts)}</span>
        <span className="muted small num">{shortDate(tx.date)}</span>
      </span>
      <span className={`num ${amount.tone}`}>{amount.text}</span>
    </a>
  );
};

export const MerchantObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, today } = useData();
  const [rhythm, setRhythm] = useState(false);
  const target = useMemo(() => ({ kind: "merchant" as const, id }), [id]);
  const history = useActivity(null, target);
  const mine = useMemo(
    () => merchantTransactions(snapshot.transactions, id),
    [snapshot.transactions, id],
  );
  const core = coreTransactions(snapshot.transactions);
  const categories = snapshot.categories;
  const topId = merchantTopCategoryId(core, id);
  const top = categories.find((c) => c.id === topId);
  const latest = [...mine].sort((a, b) => b.date.localeCompare(a.date))[0];
  const logo = mine.find((t) => t.logoUrl)?.logoUrl;
  const rules = snapshot.rules.filter((r) => mine.some((t) => ruleMatches(r, t)));
  const mineIds = new Set(mine.map((t) => t.id));
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const links = (snapshot.paybackLinks ?? []).filter(
    (l) => l.confirmed && (mineIds.has(l.chargeId) || mineIds.has(l.paybackId)),
  );
  const bars = rhythm ? weekdayBars(core, id, today) : monthBars(core, id, today);
  const prior = rhythm ? bars : bars.slice(0, -1);
  const avgCents = Math.round(prior.reduce((sum, b) => sum + b.cents, 0) / prior.length);
  const versus = merchantVersusUsual(coreSnapshot(snapshot), id, today);
  const chip = versus.complete ? heroChip(versus.gapCents, versus.usualToDateCents) : null;
  const [scrubbed, setScrubbed] = useState<string | null>(null);
  const hovered = bars.find((b) => b.key === scrubbed);
  const viaTransaction = useLocation().params.get("via") === "tx";

  return (
    <ObjectLayout
      variant={variant}
      target={target}
      label={`${id} details`}
      icon={<MerchantLogo name={id} url={logo} />}
      name={id}
      figure={{
        label: "Spent this month",
        cents: merchantSpentCents(core, id, today),
        chip: chip ? <CompareChip chip={chip} versus="usual to date" /> : null,
      }}
      scrub={hovered ? { label: hovered.label.replace(/ \$.*$/, ""), cents: hovered.cents } : null}
      onClose={onClose}
    >
      <div className="obj-props">
        <PropertyRow label="Category">
          {top ? (
            <>
              <CategoryIcon name={top.name} group={top.group} size={14} />
              {top.name}
            </>
          ) : (
            <Empty />
          )}
        </PropertyRow>
      </div>
      <div className="obj-chart-wrap">
        <div className="obj-chart-head">
          <span className="label">{rhythm ? "Weekly rhythm" : "Last 12 months"}</span>
          <span className="obj-toggle">
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Monthly trend"
              aria-pressed={!rhythm}
              onClick={() => setRhythm(false)}
            >
              <TrendingUp size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Weekly rhythm"
              aria-pressed={rhythm}
              onClick={() => setRhythm(true)}
            >
              <CalendarDays size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        </div>
        <MonthBars
          key={rhythm ? "week" : "month"}
          bars={bars}
          avgCents={avgCents}
          current={rhythm ? undefined : monthOf(today)}
          onScrub={setScrubbed}
          tip={false}
        />
      </div>
      {latest && variant === "panel" && viaTransaction ? (
        <ObjectSection title="This visit">
          <TxRowLink tx={latest} category={categories.find((c) => c.id === latest.categoryId)} />
        </ObjectSection>
      ) : null}
      {rules.length > 0 ? (
        <ObjectSection title="Always">
          <ul className="obj-rows">
            {rules.map((rule) => {
              const then = thenView(rule, categories, snapshot.tags ?? []);
              const matches = mine.filter((t) => ruleMatches(rule, t)).length;
              return (
                <li key={rule.id}>
                  <a className="obj-row" href={ruleHref(rule.id)} data-rule-link={rule.id}>
                    <span className="obj-row-main">
                      <span>{whenView(rule, snapshot.accounts).main}</span>
                      <span className="obj-chips">
                        {then.category ? <span className="pill">{then.category.name}</span> : null}
                        {then.notes.map((n) => (
                          <span className="pill" key={n}>
                            {n}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="obj-stat">
                      <span className="label">Matches</span>
                      <span className="num">{matches}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </ObjectSection>
      ) : null}
      {links.length > 0 ? (
        <ObjectSection title="Paybacks">
          <ul className="obj-rows">
            {links.map((link) => {
              const other = byId.get(mineIds.has(link.chargeId) ? link.paybackId : link.chargeId);
              return other ? (
                <li key={link.id}>
                  <TxRowLink
                    tx={other}
                    category={categories.find((c) => c.id === other.categoryId)}
                    attr="data-payback"
                  />
                </li>
              ) : null;
            })}
          </ul>
        </ObjectSection>
      ) : null}
      <ObjectSection title="History">
        <HistoryList
          batches={history.batches}
          nameOf={history.nameOf}
          busyId={history.busyId}
          onUndo={history.undo}
        />
      </ObjectSection>
    </ObjectLayout>
  );
};
