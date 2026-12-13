import { ROOMS, transactionHref } from "./hashRoute.ts";
import { merchantKey, type Transaction } from "./merchant.ts";

export interface PaletteItem {
  kind: "page" | "action" | "merchant" | "transaction";
  label: string;
  hint: string;
  href: string;
}

const CHORDS: Record<string, string> = {
  d: "#/spending",
  a: "#/wealth",
  t: "#/spending/transactions",
  c: "#/plan/cash-flow",
  b: "#/plan",
  o: "#/plan/goals",
  r: "#/settings/rules",
  k: "#/settings/categories",
  n: "#/settings/connections",
};

export const chordTarget = (key: string): string | null => CHORDS[key] ?? null;

const PAGES: PaletteItem[] = Object.values(ROOMS).flatMap((room) =>
  room.pages.map(
    (page): PaletteItem => ({
      kind: "page",
      label: room.pages.length === 1 ? room.label : `${room.label} ${page.label}`,
      hint: "Page",
      href: `#${page.path}`,
    }),
  ),
);

const ACTIONS: PaletteItem[] = [
  {
    kind: "action",
    label: "Review transactions",
    hint: "Action",
    href: "#/spending/transactions?review=1",
  },
  { kind: "action", label: "Connect an account", hint: "Action", href: "#/settings/connections" },
  { kind: "action", label: "Suggest a budget", hint: "Action", href: "#/plan" },
];

const MAX_RESULTS = 12;
const MAX_TRANSACTIONS = 5;

export const paletteResults = (query: string, transactions: Transaction[]): PaletteItem[] => {
  const q = query.trim().toLowerCase();
  if (!q) return PAGES;
  const has = (text: string) => text.toLowerCase().includes(q);
  const merchants = [...new Set(transactions.map((t) => merchantKey(t.merchant)))].filter(has).map(
    (m): PaletteItem => ({
      kind: "merchant",
      label: m,
      hint: "Merchant",
      href: `#/spending/transactions?q=${encodeURIComponent(m)}`,
    }),
  );
  const found = transactions
    .filter((t) => has(merchantKey(t.merchant)))
    .slice(0, MAX_TRANSACTIONS)
    .map(
      (t): PaletteItem => ({
        kind: "transaction",
        label: merchantKey(t.merchant),
        hint: t.date,
        href: transactionHref(t.id),
      }),
    );
  return [
    ...PAGES.filter((p) => has(p.label)),
    ...ACTIONS.filter((a) => has(a.label)),
    ...merchants,
    ...found,
  ].slice(0, MAX_RESULTS);
};
