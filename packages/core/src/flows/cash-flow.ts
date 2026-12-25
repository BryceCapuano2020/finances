import { flexibleRest } from "../budget/averages.ts";
import { dueBills } from "../budget/calendar.ts";
import { owedPaychecks } from "../budget/dues.ts";
import { rangeAverages } from "../budget/figures.ts";
import { olderIncomeIn, olderTotalsIn } from "../budget/older-range.ts";
import { spendingRowsIn, UNCATEGORIZED } from "../budget/spend.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { unpaidCents } from "../schedule/index.ts";
import { countedTransactions } from "./counted.ts";

export type FlowKind =
  | "income"
  | "netIn"
  | "fromSavings"
  | "hub"
  | "group"
  | "saved"
  | "category"
  | "spent";

export interface FlowNode {
  id: string;
  label: string;
  col: 0 | 1 | 2 | 3;
  kind: FlowKind;
  valueCents: number;
  projectedCents: number;
  usualCents: number | null;
  avgCents: number | null;
  parent?: string;
  categoryId?: string;
}

export interface FlowLink {
  source: string;
  target: string;
  valueCents: number;
}

export interface CashFlow {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  savingsRate: number;
  nodes: FlowNode[];
  links: FlowLink[];
}

export interface FlowOptions {
  today?: IsoDate;
  projected?: boolean;
  upcomingIncome?: boolean;
}

interface Entry {
  id: string;
  label: string;
  group: string;
  cents: number;
  projectedCents: number;
}

export { UNCATEGORIZED };

const OTHER_GROUP = "Other";
export const lastOther = (group: string): number => (group === OTHER_GROUP ? 1 : 0);

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

export const upcomingCategoryBills = (
  snapshot: Snapshot,
  categoryId: string,
  today: IsoDate,
  to: IsoDate,
) =>
  dueBills(snapshot, today, to)
    .filter((b) => b.categoryId === categoryId && b.date > today)
    .map((b) => ({
      id: `${b.categoryId}|${b.name}|${b.date}`,
      merchant: b.name,
      date: b.date,
      amountCents: -b.amountCents,
    }));

const incomeRows = (snapshot: Snapshot, from: IsoDate, to: IsoDate): Transaction[] => {
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  return countedTransactions(snapshot).filter(
    (t) => t.date >= from && t.date <= to && kinds.get(t.categoryId ?? "") === "income",
  );
};

const add = (
  map: Map<string, Entry>,
  category: Category | undefined,
  cents: number,
  projectedCents = 0,
) => {
  const id = category?.id ?? UNCATEGORIZED;
  const entry = map.get(id) ?? {
    id,
    label: category?.name ?? UNCATEGORIZED,
    group: category?.group ?? UNCATEGORIZED,
    cents: 0,
    projectedCents: 0,
  };
  entry.cents += cents;
  entry.projectedCents += projectedCents;
  map.set(id, entry);
};

const sum = (entries: { cents: number }[]): number => entries.reduce((s, e) => s + e.cents, 0);

const byCents = (entries: Entry[]): Entry[] =>
  [...entries].sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));

const addUpcomingIncome = (
  snapshot: Snapshot,
  today: IsoDate,
  to: IsoDate,
  income: Map<string, Entry>,
) => {
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  for (const due of owedPaychecks(snapshot, today, to)) {
    const category = byId.get(due.entry.categoryId ?? "");
    if (category?.kind === "transfer") continue;
    add(income, category, unpaidCents(due), unpaidCents(due));
  }
};

const addUpcomingBills = (
  snapshot: Snapshot,
  today: IsoDate,
  to: IsoDate,
  expense: Map<string, Entry>,
) => {
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  for (const bill of dueBills(snapshot, today, to)) {
    add(expense, byId.get(bill.categoryId), bill.amountCents, bill.amountCents);
  }
};

const addRest = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  byId: Map<string, Category>,
  expense: Map<string, Entry>,
) => {
  const month = monthOf(from);
  if (from !== `${month}-01` || to !== monthEnd(month) || month !== monthOf(today)) return;
  for (const [id, rest] of flexibleRest(snapshot, month, today))
    add(expense, byId.get(id), rest, rest);
};

const node = (
  n: Omit<FlowNode, "projectedCents" | "usualCents" | "avgCents"> & Partial<FlowNode>,
): FlowNode => ({
  projectedCents: 0,
  usualCents: null,
  avgCents: null,
  ...n,
});

export const cashFlow = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  { today, projected = false, upcomingIncome = true }: FlowOptions = {},
): CashFlow => {
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  const incomeMap = new Map<string, Entry>();
  const expenseMap = new Map<string, Entry>();
  for (const t of spendingRowsIn(snapshot, from, to)) {
    add(expenseMap, byId.get(t.categoryId ?? ""), -t.amountCents);
  }
  for (const t of incomeRows(snapshot, from, to)) {
    add(incomeMap, byId.get(t.categoryId ?? ""), t.amountCents);
  }
  for (const t of olderTotalsIn(snapshot, from, to)) {
    add(expenseMap, byId.get(t.categoryId ?? ""), t.cents);
  }
  for (const t of olderIncomeIn(snapshot, from, to)) {
    add(incomeMap, byId.get(t.categoryId ?? ""), -t.cents);
  }
  const open = today !== undefined && today >= from && today < to;
  if (open && upcomingIncome) addUpcomingIncome(snapshot, today, to, incomeMap);
  if (projected && open) {
    addUpcomingBills(snapshot, today, to, expenseMap);
    addRest(snapshot, from, to, today, byId, expenseMap);
  }
  const averages = rangeAverages(snapshot, from, to, open ? today : to);
  const usual = new Map(
    [...averages].filter(([, a]) => a.toDateCents > 0).map(([id, a]) => [id, a.toDateCents]),
  );
  const avg = new Map(
    [...averages].filter(([, a]) => a.avgCents > 0).map(([id, a]) => [id, a.avgCents]),
  );

  const allIncome = byCents([...incomeMap.values()]);
  const income = allIncome.filter((e) => e.cents !== 0 || e.projectedCents !== 0);
  const paying = income.filter((e) => e.cents > 0);
  const expense = byCents([...expenseMap.values()]);
  const incomeCents = sum(allIncome);
  const expenseCents = sum(expense);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? clampRate(netCents / incomeCents) : 0;

  const spending = expense.filter((e) => e.cents > 0);
  const netIn = expense.filter((e) => e.cents < 0).sort((a, b) => a.cents - b.cents);
  const backCents = netIn.reduce((s, e) => s - e.cents, 0);
  const moneyIn = incomeCents + backCents;
  const spendingCents = sum(spending);
  const shortfall = Math.max(0, spendingCents - moneyIn);
  // Savings that only cover income below zero reach no spending, so no ribbon carries them.
  const drawn = Math.max(0, shortfall - (sum(paying) - incomeCents));
  const saved = Math.max(0, moneyIn - spendingCents);
  const hubCents = Math.max(sum(paying) + backCents + drawn, spendingCents);

  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const toHub = (id: string, cents: number) =>
    links.push({ source: id, target: "hub", valueCents: cents });

  for (const e of income) {
    nodes.push(
      node({
        id: `inc:${e.id}`,
        label: e.label,
        col: 0,
        kind: "income",
        valueCents: e.cents,
        projectedCents: e.projectedCents,
      }),
    );
    if (e.cents > 0) toHub(`inc:${e.id}`, e.cents);
  }
  for (const e of netIn) {
    nodes.push(
      node({
        id: `in:${e.id}`,
        label: e.label,
        col: 0,
        kind: "netIn",
        valueCents: -e.cents,
        usualCents: usual.get(e.id) ?? null,
        avgCents: avg.get(e.id) ?? null,
        categoryId: e.id,
      }),
    );
    toHub(`in:${e.id}`, -e.cents);
  }
  if (shortfall > 0) {
    nodes.push(
      node({
        id: "fromSavings",
        label: "From savings",
        col: 0,
        kind: "fromSavings",
        valueCents: shortfall,
      }),
    );
    if (drawn > 0) toHub("fromSavings", drawn);
  }
  if (hubCents > 0) {
    nodes.push(node({ id: "hub", label: "Money in", col: 1, kind: "hub", valueCents: hubCents }));
  }

  const groups = new Map<string, Entry[]>();
  for (const e of spending) groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  const groupList = [...groups.entries()]
    .map(([name, entries]) => ({ name, entries, cents: sum(entries) }))
    .sort((a, b) => lastOther(a.name) - lastOther(b.name) || b.cents - a.cents);
  const memberSum = (entries: Entry[], figures: Map<string, number>): number | null => {
    const members = entries.filter((e) => figures.has(e.id));
    return members.length > 0 ? members.reduce((s, e) => s + (figures.get(e.id) ?? 0), 0) : null;
  };
  for (const g of groupList) {
    nodes.push(
      node({
        id: `group:${g.name}`,
        label: g.name,
        col: 2,
        kind: "group",
        valueCents: g.cents,
        projectedCents: g.entries.reduce((s, e) => s + e.projectedCents, 0),
        usualCents: memberSum(g.entries, usual),
        avgCents: memberSum(g.entries, avg),
      }),
    );
    links.push({ source: "hub", target: `group:${g.name}`, valueCents: g.cents });
  }
  if (saved > 0) {
    nodes.push(node({ id: "saved", label: "Saved", col: 2, kind: "saved", valueCents: saved }));
    links.push({ source: "hub", target: "saved", valueCents: saved });
  }
  for (const g of groupList) {
    for (const e of g.entries) {
      nodes.push(
        node({
          id: `cat:${e.id}`,
          label: e.label,
          col: 3,
          kind: "category",
          valueCents: e.cents,
          projectedCents: e.projectedCents,
          usualCents: usual.get(e.id) ?? null,
          avgCents: avg.get(e.id) ?? null,
          parent: `group:${g.name}`,
          categoryId: e.id,
        }),
      );
      links.push({ source: `group:${g.name}`, target: `cat:${e.id}`, valueCents: e.cents });
    }
  }
  return { incomeCents, expenseCents, netCents, savingsRate, nodes, links };
};
