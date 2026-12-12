import { monthOf } from "../dates.ts";
import type { Detector } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { sum } from "./format.ts";

const REFERENCE_APY = 0.04;

const ACT_MISSED_CENTS = 10000;
const WARN_MISSED_CENTS = 1000;

export const idleCash: Detector = (snapshot) => {
  const buffer = snapshot.bufferTargetCents;
  if (buffer === undefined) return [];
  const cash = snapshot.accounts.filter((a) => a.type === "cash");
  const total = sum(cash.map((a) => a.balanceCents));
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
      label: "Idle cash",
      link: "/accounts",
      title: `${formatDollars(idle)} idle cash could earn ${formatDollars(missed)} a month`,
      detail: `Cash above your ${formatDollars(buffer)} buffer target is not working for you. At ${REFERENCE_APY * 100}% APY it would earn about ${formatDollars(missed)} a month.`,
      figures: [
        { label: "Cash", cents: total },
        { label: "Buffer target", cents: buffer },
        { label: "Idle", cents: idle },
        { label: "Missed per month", cents: missed },
      ],
      subjectIds: cash.map((a) => a.id),
    },
  ];
};
