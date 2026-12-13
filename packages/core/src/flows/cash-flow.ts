import { spendingRowsIn } from "../budget/spend.ts";
import type { Category, IsoDate, Snapshot, Transaction } from "../domain.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { countedTransactions } from "./counted.ts";
import { usualByCategory } from "./usual.ts";

export type FlowKind =
  | "income"
  | "netIn"
  | "expected"
  | "fromSavings"
  | "hub"
  | "group"
  | "saved"
  | "category";

export interface FlowNode {
  id: string;
  label: string;
  col: 0 | 1 | 2 | 3;
  kind: FlowKind;
  valueCents: number;
  projectedCents: number;
  usualCents: number | null;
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
};

const node = (
  n: Omit<FlowNode, "projectedCents" | "usualCents"> & Partial<FlowNode>,
): FlowNode => ({
  projectedCents: 0,
  usualCents: null,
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
  const actual = new Map([...expenseMap].map(([id, e]) => [id, e.cents]));
  const open = today !== undefined && today >= from && today < to;
  if (projected && open) addUpcoming(snapshot, today, to, incomeMap, expenseMap);
  for (const [id, cents] of Object.entries(plan)) {
    const entry = expenseMap.get(id);
    if (entry) entry.cents = cents;
    else add(expenseMap, byId.get(id), cents);
  }
  const usual = usualByCategory(snapshot, from, to, actual, {
    today: today ?? to,
    projected: projected || !open,
  });

  const allIncome = byCents([...incomeMap.values()]);
  const income = allIncome.filter((e) => e.cents > 0);
  const expense = byCents([...expenseMap.values()]);
  const incomeCents = sum(allIncome);
  const expenseCents = sum(expense);
  const netCents = incomeCents - expenseCents;
  const savingsRate = incomeCents > 0 ? clampRate(netCents / incomeCents) : 0;

  const spending = expense.filter((e) => e.cents > 0);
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
        categoryId: e.id,
      }),
    );
    toHub(`in:${e.id}`, -e.cents);
  }
  if (shortfall > 0) {
    const closed = today === undefined || to < today;
    const id = closed ? "fromSavings" : "expected";
    nodes.push(
      node({
        id,
        label: closed ? "From savings" : "Expected income",
        col: 0,
        kind: closed ? "fromSavings" : "expected",
        valueCents: shortfall,
        projectedCents: closed ? 0 : shortfall,
      }),
    );
    toHub(id, shortfall);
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
          parent: `group:${g.name}`,
          categoryId: e.id,
        }),
      );
      links.push({ source: `group:${g.name}`, target: `cat:${e.id}`, valueCents: e.cents });
    }
  }
  return { incomeCents, expenseCents, netCents, savingsRate, nodes, links };
};
