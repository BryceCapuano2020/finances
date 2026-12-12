import { isExpense } from "../categorize/category-kind.ts";
import { daysBetween, monthOf } from "../dates.ts";
import type { Detector, Snapshot } from "../domain.ts";
import { netTransactions } from "../flows/net.ts";
import { formatDollars } from "../money.ts";
import { sum } from "./format.ts";

const REFERENCE_APY = 0.04;

const WINDOW_DAYS = 90;
const WINDOW_MONTHS = 3;
const BUFFER_MONTHS = 2;
const ACT_MISSED_CENTS = 10000;
const WARN_MISSED_CENTS = 1000;
const MIN_HISTORY_DAYS = 60;

const monthlyOutflow = (snapshot: Snapshot): number => {
  const expenseIds = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const spending = netTransactions(snapshot).filter((t) => {
    const age = daysBetween(t.date, snapshot.asOf);
    return t.categoryId !== null && expenseIds.has(t.categoryId) && age >= 0 && age < WINDOW_DAYS;
  });
  return Math.round(-sum(spending.map((t) => t.amountCents)) / WINDOW_MONTHS);
};

const historyDays = (snapshot: Snapshot): number => {
  const dates = snapshot.transactions.map((t) => t.date).sort();
  return dates[0] ? daysBetween(dates[0], snapshot.asOf) : 0;
};

export const idleCash: Detector = (snapshot) => {
  const cash = snapshot.accounts.filter((a) => a.type === "cash");
  const total = sum(cash.map((a) => a.balanceCents));
  const outflow = monthlyOutflow(snapshot);
  if (outflow <= 0 || historyDays(snapshot) < MIN_HISTORY_DAYS) return [];
  const buffer = BUFFER_MONTHS * outflow;
  const idle = total - buffer;
  if (idle <= 0) return [];
  const missed = Math.round((idle * REFERENCE_APY) / 12);
  const severity =
    missed > ACT_MISSED_CENTS ? "act" : missed >= WARN_MISSED_CENTS ? "warn" : "info";
  return [
    {
      key: `cash_savings:idle_cash:${monthOf(snapshot.asOf)}`,
      kind: "cash_savings",
      severity,
      title: `${formatDollars(idle)} idle cash could earn ${formatDollars(missed)} a month`,
      detail: `Cash above two months of spending is not working for you. At ${REFERENCE_APY * 100}% APY it would earn about ${formatDollars(missed)} a month.`,
      figures: [
        { label: "Cash", cents: total },
        { label: "Buffer", cents: buffer },
        { label: "Idle", cents: idle },
        { label: "Missed per month", cents: missed },
      ],
      subjectIds: cash.map((a) => a.id),
    },
  ];
};
