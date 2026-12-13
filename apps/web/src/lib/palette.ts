import type { Account, Category } from "@finances/core";
import { formatCents } from "@finances/core";
import { longDay } from "./dates.ts";
import { buildHash, parseHash, ROOMS, transactionHref } from "./hashRoute.ts";
import { merchantKey, rowTitle, type Transaction } from "./merchant.ts";

export interface PaletteItem {
  kind: "page" | "action" | "category" | "account" | "merchant" | "transaction";
  label: string;
  hint: string;
  href: string;
}

export interface PaletteData {
  transactions: Transaction[];
  accounts?: Account[];
  categories?: Category[];
}

export interface Chord {
  key: string;
  label: string;
  target: string;
}

export const CHORDS: Chord[] = [
  { key: "d", label: "Spending", target: "/spending" },
  { key: "t", label: "Transactions", target: "/spending/transactions" },
  { key: "c", label: "Cash flow", target: "/spending?view=cashflow" },
  { key: "i", label: "Review", target: "/review" },
  { key: "b", label: "Budget", target: "/plan" },
  { key: "o", label: "Goals", target: "/plan/goals" },
  { key: "w", label: "Wealth", target: "/wealth" },
  { key: "k", label: "Categories", target: "/settings/categories" },
  { key: "r", label: "Rules", target: "/settings/rules" },
  { key: "n", label: "Connections", target: "/settings/connections" },
];

const PERIOD_PATHS = ["/spending", "/plan", "/review", "/wealth"];

export const chordHash = (key: string, current: string): string | null => {
  const chord = CHORDS.find((c) => c.key === key);
  if (!chord) return null;
  const [path = "/", query = ""] = chord.target.split("?");
  const params = new URLSearchParams(query);
  const period = parseHash(current).params.get("p");
  if (period && PERIOD_PATHS.includes(path)) params.set("p", period);
  return buildHash(path, params);
};

interface Entry extends PaletteItem {
  words: string;
}

const KEYWORDS: Record<string, string> = {
  "/spending": "dashboard home insights",
  "/spending/transactions": "activity",
  "/review": "inbox queue",
  "/plan": "budget recurring bills",
  "/plan/goals": "savings",
  "/wealth": "net worth accounts balances",
  "/settings/categories": "category",
  "/settings/rules": "rule",
  "/settings/connections": "banks sync plaid reconnect connect",
};

const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

const entry = (item: PaletteItem, words = ""): Entry => ({ ...item, words });

const pageEntries = (): Entry[] => [
  ...Object.values(ROOMS).flatMap((room) =>
    room.pages.map((page) =>
      entry(
        {
          kind: "page",
          label: room.pages.length === 1 ? room.label : `${room.label} ${page.label}`,
          hint: "Page",
          href: `#${page.path}`,
        },
        KEYWORDS[page.path],
      ),
    ),
  ),
  entry(
    {
      kind: "page",
      label: "Spending Cash flow",
      hint: "Page",
      href: "#/spending?view=cashflow",
    },
    "sankey income",
  ),
];

const PAGES = pageEntries();

const ACTIONS: Entry[] = [
  entry(
    { kind: "action", label: "Connect an account", hint: "Action", href: "#/settings/connections" },
    "bank plaid",
  ),
];

const MAX_RESULTS = 12;
const MAX_TRANSACTIONS = 5;

const matches = (e: Entry, q: string): boolean => squash(`${e.label} ${e.words}`).includes(q);

export const paletteResults = (query: string, data: PaletteData): PaletteItem[] => {
  const q = squash(query);
  if (!q) return PAGES;
  const has = (text: string) => squash(text).includes(q);
  const institutions = new Map((data.accounts ?? []).map((a) => [a.id, a.institution]));
  const titled = data.transactions.map((t) => ({
    t,
    row: rowTitle(t, institutions.get(t.accountId) ?? ""),
  }));
  const categories = (data.categories ?? [])
    .filter((c) => has(c.name))
    .map(
      (c): PaletteItem => ({
        kind: "category",
        label: c.name,
        hint: "Category",
        href: `#/spending/transactions?cat=${encodeURIComponent(c.id)}`,
      }),
    );
  const accounts = (data.accounts ?? [])
    .filter((a) => has(a.name))
    .map(
      (a): PaletteItem => ({ kind: "account", label: a.name, hint: "Account", href: "#/wealth" }),
    );
  const merchants = [
    ...new Map(
      titled.filter((x) => !x.row.venmo).map((x) => [x.row.title.toLowerCase(), x.row.title]),
    ).values(),
  ]
    .filter(has)
    .map(
      (m): PaletteItem => ({
        kind: "merchant",
        label: m,
        hint: "Merchant",
        href: `#/spending/transactions?q=${encodeURIComponent(m)}`,
      }),
    );
  const found = titled
    .filter(({ t, row }) =>
      has(`${row.title} ${row.memo ?? ""} ${merchantKey(t.merchant)} ${row.venmo ? "venmo" : ""}`),
    )
    .sort((a, b) => b.t.date.localeCompare(a.t.date))
    .slice(0, MAX_TRANSACTIONS)
    .map(
      ({ t, row }): PaletteItem => ({
        kind: "transaction",
        label: row.title,
        hint: `${longDay(t.date)} ${formatCents(t.amountCents)}`,
        href: transactionHref(t.id),
      }),
    );
  return [
    ...PAGES.filter((p) => matches(p, q)),
    ...ACTIONS.filter((a) => matches(a, q)),
    ...categories,
    ...accounts,
    ...merchants,
    ...found,
  ].slice(0, MAX_RESULTS);
};
