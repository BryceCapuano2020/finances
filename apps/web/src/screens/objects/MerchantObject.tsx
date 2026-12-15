import {
  type Category,
  merchantMonthly,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantWeekday,
} from "@finances/core";
import { CalendarDays, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { type Bar, BarsChart } from "../../charts/ObjectCharts.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useData } from "../../data.tsx";
import { useActivity } from "../../hooks/useActivity.ts";
import { monthLabel, shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { ruleHref, transactionHref } from "../../lib/hashRoute.ts";
import { coreTransactions, displayName, type Transaction } from "../../lib/merchant.ts";
import { merchantTransactions } from "../../lib/objectData.ts";
import { ruleMatches } from "../../lib/rules.ts";
import { thenView, whenView } from "../../lib/ruleView.ts";
import { txAmount } from "../../lib/txAmount.ts";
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

const monthBars = (core: ReturnType<typeof coreTransactions>, name: string, asOf: string): Bar[] =>
  merchantMonthly(core, name, asOf).map((m) => ({
    key: m.month,
    label: monthLabel(m.month),
    initial: monthLabel(m.month).slice(0, 1),
    cents: m.cents,
  }));

const weekdayBars = (
  core: ReturnType<typeof coreTransactions>,
  name: string,
  asOf: string,
): Bar[] =>
  merchantWeekday(core, name, asOf).map((d) => ({
    key: String(d.weekday),
    label: WEEKDAY_NAMES[d.weekday] ?? "",
    initial: (WEEKDAY_NAMES[d.weekday] ?? "").slice(0, 1),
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

  return (
    <ObjectLayout
      variant={variant}
      target={target}
      label={`${id} details`}
      icon={<MerchantLogo name={id} url={logo} />}
      name={id}
      figure={{
        label: "Spent this month",
        value: formatDollars(merchantSpentCents(core, id, today)),
      }}
      onClose={onClose}
    >
      <div className="obj-props">
        <PropertyRow label="Name">{id}</PropertyRow>
        <PropertyRow label="Logo">
          {logo ? <MerchantLogo name={id} url={logo} /> : <span className="muted">None</span>}
        </PropertyRow>
        <PropertyRow label="Category">
          {top ? (
            <>
              <CategoryIcon name={top.name} group={top.group} size={14} />
              {top.name}
            </>
          ) : (
            <span className="muted">None</span>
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
        <BarsChart
          key={rhythm ? "week" : "month"}
          bars={bars}
          label={rhythm ? "Spending by weekday" : "Spending by month"}
        />
      </div>
      {latest ? (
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
                      <span className="muted small">
                        {[then.category?.name, ...then.notes].filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <span className="num">
                      {matches}
                      <span className="sr"> matches</span>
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
