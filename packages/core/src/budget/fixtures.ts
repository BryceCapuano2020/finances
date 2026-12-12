import type { Snapshot, Transaction } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";

export const dining = category({ id: "dining", variability: "flexible" });
export const rent = category({ id: "rent", variability: "fixed" });
export const insurance = category({ id: "insurance", variability: "non_monthly" });
export const pay = category({ id: "pay", kind: "income" });
export const moves = category({ id: "moves", kind: "transfer" });

export const spend = (
  id: string,
  date: string,
  cents: number,
  categoryId = "dining",
): Transaction => tx({ id, date, amountCents: -cents, categoryId });

export const income = (id: string, date: string, cents: number): Transaction =>
  tx({ id, date, amountCents: cents, categoryId: "pay", merchant: "Employer" });

export const monthly = (categoryId: string, months: string[], cents: number[]): Transaction[] =>
  months.map((m, i) => spend(`${categoryId}-${m}`, `${m}-10`, cents[i] ?? 0, categoryId));

export const ledger = (over: Partial<Snapshot>): Snapshot =>
  withSnapshot({ categories: [dining, rent, insurance, pay, moves], ...over });

export const HALF_YEAR = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
