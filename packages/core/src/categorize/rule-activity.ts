import { olderStart } from "../budget/older-range.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { analyzeRules } from "./analyze.ts";

const RULE_MONTHS = 12;

export interface RuleActivity {
  rows: Transaction[];
  months: { month: IsoMonth; count: number }[];
  average: number;
  since: IsoMonth | null;
}

const loadedSince = (snapshot: Snapshot): IsoMonth | null => {
  const dates = olderStart(snapshot)
    ? [snapshot.older?.before ?? ""]
    : snapshot.transactions.map((t) => t.date).sort();
  return dates[0] ? monthOf(dates[0]) : null;
};

export const ruleActivity = (snapshot: Snapshot, id: string, today: IsoDate): RuleActivity => {
  const stats = analyzeRules(snapshot.rules, snapshot.transactions).find((s) => s.id === id);
  const matched = new Set(stats?.matchIds);
  const rows = snapshot.transactions
    .filter((t) => matched.has(t.id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const months = Array.from({ length: RULE_MONTHS }, (_, i) => {
    const month = addMonths(monthOf(today), i + 1 - RULE_MONTHS);
    return { month, count: rows.filter((t) => monthOf(t.date) === month).length };
  });
  const first = monthOf(rows.at(-1)?.date ?? today);
  const complete = months.slice(0, -1).filter((m) => m.month >= first);
  const total = complete.reduce((sum, m) => sum + m.count, 0);
  const average = complete.length ? Math.round(total / complete.length) : 0;
  return { rows, months, average, since: loadedSince(snapshot) };
};
