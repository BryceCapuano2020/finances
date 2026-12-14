import { roundedByKey } from "../budget/round.ts";
import type { FlowNode } from "./cash-flow.ts";

export interface FlowFigure {
  valueCents: number;
  avgCents: number | null;
  usualCents: number | null;
  compareCents: number | null;
  changeCents: number | null;
}

export interface FlowFigures {
  byId: Map<string, FlowFigure>;
  incomeCents: number;
  spentCents: number;
}

type Field = "valueCents" | "avgCents" | "usualCents";

const spends = (n: FlowNode) => n.kind === "category" || n.kind === "netIn";
const spendSign = (n: FlowNode, cents: number) => (n.kind === "netIn" ? -cents : cents);
const total = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

const rounded = (nodes: FlowNode[], field: Field, sign: boolean): Map<string, number> =>
  roundedByKey(
    new Map(
      nodes.flatMap((n) => {
        const cents = n[field];
        return cents === null ? [] : [[n.id, sign ? spendSign(n, cents) : cents] as const];
      }),
    ),
  );

export const flowFigures = (nodes: FlowNode[], projected: boolean): FlowFigures => {
  const leaves = nodes.filter(spends);
  const incomes = nodes.filter((n) => n.kind === "income");
  const pools: Record<Field, Map<string, number>> = {
    valueCents: rounded(leaves, "valueCents", true),
    avgCents: rounded(leaves, "avgCents", false),
    usualCents: rounded(leaves, "usualCents", false),
  };
  const income = rounded(incomes, "valueCents", false);
  const kidsOf = (g: FlowNode) => leaves.filter((n) => n.parent === g.id);
  const shownSpend = (n: FlowNode, field: Field): number | null => {
    if (n.kind === "group") {
      const kids = kidsOf(n).filter((k) => k[field] !== null);
      return kids.length === 0 ? null : total(kids.map((k) => pools[field].get(k.id) ?? 0));
    }
    return n[field] === null ? null : (pools[field].get(n.id) ?? 0);
  };
  const compared = (n: FlowNode): number | null =>
    shownSpend(n, projected ? "avgCents" : "usualCents");
  const anyHistory = nodes.some((n) => spends(n) && compared(n) !== null);
  const byId = new Map<string, FlowFigure>();
  for (const n of nodes) {
    const value = n.kind === "income" ? (income.get(n.id) ?? 0) : shownSpend(n, "valueCents");
    const compare = compared(n);
    const isSpend = spends(n) || n.kind === "group";
    const change = isSpend && anyHistory && value !== null ? value - (compare ?? 0) : null;
    byId.set(n.id, {
      valueCents: n.kind === "netIn" ? -(value ?? 0) : (value ?? 0),
      avgCents: shownSpend(n, "avgCents"),
      usualCents: shownSpend(n, "usualCents"),
      compareCents: compare,
      changeCents: change === null ? null : n.kind === "netIn" ? -change : change,
    });
  }
  const spent = total(
    nodes.filter((n) => n.kind === "group").map((n) => byId.get(n.id)?.valueCents ?? 0),
  );
  const netIn = total(
    nodes.filter((n) => n.kind === "netIn").map((n) => byId.get(n.id)?.valueCents ?? 0),
  );
  const incomeCents = total(incomes.map((n) => byId.get(n.id)?.valueCents ?? 0));
  const moneyIn = incomeCents + netIn;
  const set = (id: string, cents: number) => {
    const known = byId.get(id);
    if (known) known.valueCents = cents;
  };
  set("hub", Math.max(moneyIn, spent));
  set("saved", Math.max(0, moneyIn - spent));
  set("fromSavings", Math.max(0, spent - moneyIn));
  return { byId, incomeCents, spentCents: spent - netIn };
};
