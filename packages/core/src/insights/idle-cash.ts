import { daysBetween, monthOf } from "../dates.ts";
import type { Detector, Snapshot } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { sum } from "./format.ts";

const REFERENCE_APY = 0.04;

const WINDOW_DAYS = 90;
const WINDOW_MONTHS = 3;
const BUFFER_MONTHS = 2;
const ACT_MISSED_CENTS = 10000;
const WARN_MISSED_CENTS = 1000;

const monthlyOutflow = (snapshot: Snapshot): number => {
  const transferIds = new Set(
    snapshot.categories.filter((c) => c.kind === "transfer").map((c) => c.id),
  );
  const outflows = snapshot.transactions.filter((t) => {
    const age = daysBetween(t.date, snapshot.asOf);
    const isTransfer = t.categoryId !== null && transferIds.has(t.categoryId);
    return t.amountCents < 0 && age >= 0 && age < WINDOW_DAYS && !isTransfer;
  });
  return Math.round(-sum(outflows.map((t) => t.amountCents)) / WINDOW_MONTHS);
};

export const idleCash: Detector = (snapshot) => {
  const cash = snapshot.accounts.filter((a) => a.type === "cash");
  const total = sum(cash.map((a) => a.balanceCents));
  const buffer = BUFFER_MONTHS * monthlyOutflow(snapshot);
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
