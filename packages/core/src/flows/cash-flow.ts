import { categoryAverages } from "../budget/averages.ts";
import { projectedSpendCents, rangeAverages } from "../budget/figures.ts";
import { spendingRowsIn } from "../budget/spend.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { countedTransactions } from "./counted.ts";
import { upcomingPaychecks } from "./paychecks.ts";

export type FlowKind = "income" | "netIn" | "fromSavings" | "hub" | "group" | "saved" | "category";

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
  plan?: Record<string, number>;
}

interface Entry {
  id: string;
  label: string;
  group: string;
  cents: number;
  projectedCents: number;
}

export const UNCATEGORIZED = "Uncategorized";

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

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

const byCents = (entries: Entry[]): Entry[] => [...entries].sort((a, b) => b.cents - a.cents);

const addUpcoming = (
  snapshot: Snapshot,
  today: IsoDate,
  to: IsoDate,
  income: Map<string, Entry>,
  expense: Map<string, Entry>,
) => {
  const byId = new Map(snapshot.categories.map((c) => [c.id, c]));
  for (const stream of liveStreams(snapshot.recurring, today)) {
    const category = byId.get(stream.categoryId ?? "");
    if (!stream.nextDate || category?.kind === "transfer") continue;
    for (let due = stream.nextDate; due <= to; due = nextOccurrence(due, stream.cadence)) {
      if (due <= today) continue;
      const cents = Math.abs(stream.amountCents);
      if (stream.amountCents > 0) add(income, category, cents, cents);
      else add(expense, category, cents, cents);
    }
  }
  for (const check of upcomingPaychecks(snapshot, today, to)) {
    add(income, byId.get(check.categoryId ?? ""), check.cents, check.cents);
  }
};

const addPace = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  byId: Map<string, Category>,
  expense: Map<string, Entry>,
) => {
  const month = monthOf(from);
  if (from !== `${month}-01` || to !== monthEnd(month)) return;
  const target = projectedSpendCents(snapshot, month, today);
  if (target === null) return;
  const have = [...expense.values()].reduce((s, e) => s + e.cents, 0);
  const weights = categoryAverages(snapshot, month, today)
    .filter((a) => byId.get(a.categoryId)?.variability === "flexible")
    .map((a) => ({ id: a.categoryId, weight: Math.max(0, a.avgMonthCents - a.avgToDateCents) }))
    .filter((w) => w.weight > 0);
  const total = weights.reduce((s, w) => s + w.weight, 0);
  const rest = target - have;
  if (rest <= 0 || total === 0) return;
  let left = rest;
  weights.forEach((w, i) => {
    const share = i === weights.length - 1 ? left : Math.round((rest * w.weight) / total);
    left -= share;
    add(expense, byId.get(w.id), share, share);
  });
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
  { today, projected = false, plan = {} }: FlowOptions = {},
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
  const open = today !== undefined && today >= from && today < to;
  if (projected && open) {
    addUpcoming(snapshot, today, to, incomeMap, expenseMap);
    addPace(snapshot, from, to, today, byId, expenseMap);
  }
  for (const [id, cents] of Object.entries(plan)) {
    const entry = expenseMap.get(id);
    if (entry) entry.cents = cents;
    else add(expenseMap, byId.get(id), cents);
  }
  const averages = rangeAverages(snapshot, from, to, open ? today : to);
  const usual = new Map(
    [...averages].filter(([, a]) => a.toDateCents > 0).map(([id, a]) => [id, a.toDateCents]),
  );
  const avg = new Map(
    [...averages].filter(([, a]) => a.avgCents > 0).map(([id, a]) => [id, a.avgCents]),
  );

  const allIncome = byCents([...incomeMap.values()]);
  const income = allIncome.filter((e) => e.cents > 0);
  const expense = byCents([...expenseMap.values()]);
  const incomeCents = sum(allIncome);
  const expenseCents = sum(expense);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? clampRate(netCents / incomeCents) : 0;

  const spending = expense.filter((e) => e.cents > 0 || (e.cents === 0 && e.id in plan));
  const netIn = expense.filter((e) => e.cents < 0).sort((a, b) => a.cents - b.cents);
  const moneyIn = sum(income) + netIn.reduce((s, e) => s - e.cents, 0);
  const spendingCents = sum(spending);
  const shortfall = Math.max(0, spendingCents - moneyIn);
  const saved = Math.max(0, moneyIn - spendingCents);
  const hubCents = Math.max(moneyIn, spendingCents);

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
    toHub(`inc:${e.id}`, e.cents);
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
    toHub("fromSavings", shortfall);
  }
  if (hubCents > 0) {
    nodes.push(node({ id: "hub", label: "Money in", col: 1, kind: "hub", valueCents: hubCents }));
  }

  const groups = new Map<string, Entry[]>();
  for (const e of spending) groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  const groupList = [...groups.entries()]
    .map(([name, entries]) => ({ name, entries, cents: sum(entries) }))
    .sort((a, b) => b.cents - a.cents);
  const groupUsual = (name: string): number | null => {
    const members = expense.filter((e) => e.group === name && usual.has(e.id));
    return members.length > 0 ? members.reduce((s, e) => s + (usual.get(e.id) ?? 0), 0) : null;
  };
  const groupAvg = (name: string): number | null => {
    const members = expense.filter((e) => e.group === name && avg.has(e.id));
    return members.length > 0 ? members.reduce((s, e) => s + (avg.get(e.id) ?? 0), 0) : null;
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
        usualCents: groupUsual(g.name),
        avgCents: groupAvg(g.name),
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
