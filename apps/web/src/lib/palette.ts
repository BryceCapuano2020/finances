import type { Transaction } from "@finances/core";
import { ROUTE_LABELS } from "./hashRoute.ts";

export interface PaletteItem {
  kind: "page" | "action" | "merchant" | "transaction";
  label: string;
  hint: string;
  href: string;
}

const CHORDS: Record<string, string> = {
  d: "#/",
  a: "#/accounts",
  t: "#/transactions",
  c: "#/cash-flow",
  b: "#/budget",
  o: "#/goals",
  r: "#/rules",
  k: "#/categories",
  n: "#/connections",
};

export const chordTarget = (key: string): string | null => CHORDS[key] ?? null;

const PAGES: PaletteItem[] = Object.entries(ROUTE_LABELS).map(([path, label]) => ({
  kind: "page",
  label,
  hint: "Page",
  href: `#${path}`,
}));

const ACTIONS: PaletteItem[] = [
  { kind: "action", label: "Review transactions", hint: "Action", href: "#/transactions?review=1" },
  { kind: "action", label: "Connect an account", hint: "Action", href: "#/connections" },
  { kind: "action", label: "Suggest a budget", hint: "Action", href: "#/budget" },
];

const MAX_RESULTS = 12;
const MAX_TRANSACTIONS = 5;

export const paletteResults = (query: string, transactions: Transaction[]): PaletteItem[] => {
  const q = query.trim().toLowerCase();
  if (!q) return PAGES;
  const has = (text: string) => text.toLowerCase().includes(q);
  const merchants = [...new Set(transactions.map((t) => t.merchant))].filter(has).map(
    (m): PaletteItem => ({
      kind: "merchant",
      label: m,
      hint: "Merchant",
      href: `#/transactions?q=${encodeURIComponent(m)}`,
    }),
  );
  const found = transactions
    .filter((t) => has(t.merchant))
    .slice(0, MAX_TRANSACTIONS)
    .map(
      (t): PaletteItem => ({
        kind: "transaction",
        label: t.merchant,
        hint: t.date,
        href: `#/transactions?tx=${encodeURIComponent(t.id)}`,
      }),
    );
  return [
    ...PAGES.filter((p) => has(p.label)),
    ...ACTIONS.filter((a) => has(a.label)),
    ...merchants,
    ...found,
  ].slice(0, MAX_RESULTS);
};
