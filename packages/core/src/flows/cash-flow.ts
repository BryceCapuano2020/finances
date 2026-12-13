import { spendingRowsIn } from "../budget/spend.ts";
import type { Category, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "./counted.ts";

export interface FlowNode {
  id: string;
  label: string;
  col: 0 | 1 | 2 | 3;
  valueCents: number;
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

interface Entry {
  id: string;
  label: string;
  group: string;
  cents: number;
}

const UNCATEGORIZED = "Uncategorized";

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

const incomeRows = (snapshot: Snapshot, from: IsoDate, to: IsoDate): Transaction[] => {
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  return countedTransactions(snapshot).filter(
    (t) =>
      t.date >= from &&
      t.date <= to &&
      (kinds.get(t.categoryId ?? "") === "income" ||
        (kinds.get(t.categoryId ?? "") === undefined && t.amountCents > 0)),
  );
};

const add = (map: Map<string, Entry>, category: Category | undefined, cents: number) => {
  const id = category?.id ?? UNCATEGORIZED;
  const entry = map.get(id) ?? {
    id,
    label: category?.name ?? UNCATEGORIZED,
    group: category?.group ?? UNCATEGORIZED,
    cents: 0,
  };
  entry.cents += cents;
  map.set(id, entry);
};

const byCents = (m: Map<string, Entry>) => [...m.values()].sort((a, b) => b.cents - a.cents);

const absorbCredits = (entries: Entry[]): Entry[] => {
  const live = entries.filter((e) => e.cents > 0).map((e) => ({ ...e }));
  for (const credit of entries.filter((e) => e.cents < 0)) {
    let left = -credit.cents;
    const targets = [
      ...live.filter((e) => e.group === credit.group),
      ...live.filter((e) => e.group !== credit.group),
    ];
    for (const target of targets) {
      const take = Math.min(left, target.cents);
      target.cents -= take;
      left -= take;
    }
  }
  return live.filter((e) => e.cents > 0).sort((a, b) => b.cents - a.cents);
};

const totals = (snapshot: Snapshot, from: IsoDate, to: IsoDate) => {
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  const income = new Map<string, Entry>();
  const expense = new Map<string, Entry>();
  for (const t of spendingRowsIn(snapshot, from, to)) {
    add(expense, byId.get(t.categoryId ?? ""), -t.amountCents);
  }
  for (const t of incomeRows(snapshot, from, to)) {
    add(income, byId.get(t.categoryId ?? ""), t.amountCents);
  }
  return { income: byCents(income), expense: byCents(expense) };
};

const sum = (entries: { cents: number }[]): number => entries.reduce((s, e) => s + e.cents, 0);

export const cashFlow = (snapshot: Snapshot, from: IsoDate, to: IsoDate): CashFlow => {
  const all = totals(snapshot, from, to);
  const incomeCents = sum(all.income);
  const expenseCents = sum(all.expense);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? clampRate(netCents / incomeCents) : 0;

  const income = all.income.filter((e) => e.cents > 0);
  const expense = absorbCredits(all.expense);
  const flowIncome = sum(income);
  const flowExpense = sum(expense);
  const flowNet = flowIncome - flowExpense;

  const groups = new Map<string, Entry[]>();
  for (const e of expense) groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  const groupList = [...groups.entries()]
    .map(([name, entries]) => ({ name, entries, cents: sum(entries) }))
    .sort((a, b) => b.cents - a.cents);

  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const hubCents = Math.max(flowIncome, flowExpense);

  for (const e of income) {
    nodes.push({ id: `inc:${e.id}`, label: e.label, col: 0, valueCents: e.cents });
    links.push({ source: `inc:${e.id}`, target: "hub", valueCents: e.cents });
  }
  if (flowNet < 0) {
    nodes.push({ id: "deficit", label: "Deficit", col: 0, valueCents: -flowNet });
    links.push({ source: "deficit", target: "hub", valueCents: -flowNet });
  }
  if (hubCents > 0) {
    const label = incomeCents > 0 ? "Income" : "Spending";
    nodes.push({ id: "hub", label, col: 1, valueCents: hubCents });
  }
  for (const g of groupList) {
    nodes.push({ id: `group:${g.name}`, label: g.name, col: 2, valueCents: g.cents });
    links.push({ source: "hub", target: `group:${g.name}`, valueCents: g.cents });
  }
  if (flowNet > 0) {
    nodes.push({ id: "savings", label: "Savings", col: 2, valueCents: flowNet });
    links.push({ source: "hub", target: "savings", valueCents: flowNet });
  }
  for (const g of groupList) {
    for (const e of g.entries) {
      nodes.push({ id: `cat:${e.id}`, label: e.label, col: 3, valueCents: e.cents });
      links.push({ source: `group:${g.name}`, target: `cat:${e.id}`, valueCents: e.cents });
    }
  }
  return { incomeCents, expenseCents, netCents, savingsRate, nodes, links };
};
