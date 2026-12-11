import type { Category, IsoDate, Transaction } from "@finances/core";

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
const MIN_INCOME_SHARE = 0.1;
const DAYS_PER_MONTH = 30;

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

const totals = (
  categories: Category[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
) => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const income = new Map<string, Entry>();
  const expense = new Map<string, Entry>();
  for (const t of transactions) {
    if (t.date < from || t.date > to) continue;
    const category = t.categoryId ? byId.get(t.categoryId) : undefined;
    if (category?.kind === "transfer") continue;
    const isIncome = category ? category.kind === "income" : t.amountCents > 0;
    const map = isIncome ? income : expense;
    const id = category?.id ?? UNCATEGORIZED;
    const entry = map.get(id) ?? {
      id,
      label: category?.name ?? UNCATEGORIZED,
      group: category?.group ?? UNCATEGORIZED,
      cents: 0,
    };
    entry.cents += isIncome ? t.amountCents : -t.amountCents;
    map.set(id, entry);
  }
  const sorted = (m: Map<string, Entry>) => [...m.values()].sort((a, b) => b.cents - a.cents);
  return { income: sorted(income), expense: sorted(expense) };
};

const sum = (entries: { cents: number }[]): number => entries.reduce((s, e) => s + e.cents, 0);

export const cashFlow = (
  categories: Category[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
): CashFlow => {
  const all = totals(categories, transactions, from, to);
  const incomeCents = sum(all.income);
  const expenseCents = sum(all.expense);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? clampRate(netCents / incomeCents) : 0;

  const income = all.income.filter((e) => e.cents > 0);
  const expense = all.expense.filter((e) => e.cents > 0);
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
  if (hubCents > 0) nodes.push({ id: "hub", label: "Income", col: 1, valueCents: hubCents });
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

export const displayedSavingsRate = (
  month: Pick<CashFlow, "incomeCents" | "savingsRate">,
  trailing: Pick<CashFlow, "incomeCents">,
  trailingDays: number,
): number | null => {
  const monthlyAverage = trailing.incomeCents / (trailingDays / DAYS_PER_MONTH);
  return month.incomeCents < monthlyAverage * MIN_INCOME_SHARE
    ? null
    : clampRate(month.savingsRate);
};
