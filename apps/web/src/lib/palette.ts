import {
  type Account,
  type BankHit,
  bankSnippet,
  type Category,
  type IsoDate,
  personKey,
  personOf,
} from "@finances/core";
import { ADD_BANK } from "./copy.ts";
import { longDay } from "./dates.ts";
import { formatNet } from "./format.ts";
import { nearText, squash } from "./fuzzy.ts";
import { buildHash, objectPath, parseHash, ROOMS, transactionHref } from "./hashRoute.ts";
import { coreTransaction, merchantKey, rowTitle, type Transaction } from "./merchant.ts";
import { commandItems, type PaletteCommand } from "./paletteCommands.ts";

export interface PaletteItem {
  tag?: string;
  kind:
    | "page"
    | "action"
    | "setting"
    | "category"
    | "account"
    | "merchant"
    | "person"
    | "transaction";
  label: string;
  hint: string;
  amount?: { text: string; tone: "pos" | "" };
  href: string;
  command?: PaletteCommand;
  why?: BankHit;
}

export interface PaletteData {
  neverPosted?: ReadonlySet<string>;
  today: IsoDate;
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
  { key: "b", label: "Budget", target: "/budget" },
  { key: "w", label: "Wealth", target: "/wealth" },
  { key: "k", label: "Categories", target: "/settings/categories" },
  { key: "r", label: "Rules", target: "/settings/rules" },
  { key: "n", label: "Connections", target: "/settings/connections" },
];

const PERIOD_PATHS = ["/spending", "/budget", "/review", "/wealth"];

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
  "/budget": "recurring bills savings",
  "/wealth": "net worth accounts balances",
  "/settings/categories": "category",
  "/settings/rules": "rule",
  "/settings/connections": "banks sync plaid connect",
  "/settings/display": "cents money preferences",
  "/settings/agents": "agents mcp claude connections revoke",
  "/settings/data": "export download csv json backup",
};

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
  entry(
    { kind: "page", label: "Bills and paychecks", hint: "Page", href: "#/budget/schedule" },
    "recurring subscriptions schedule",
  ),
];

const PAGES = pageEntries();

const ACTIONS: Entry[] = [
  entry(
    { kind: "action", label: ADD_BANK, hint: "Action", href: "#/settings/connections" },
    "connect account plaid",
  ),
];

const SETTINGS: Entry[] = [
  entry(
    {
      kind: "setting",
      label: "Reconnect bank",
      hint: "Setting",
      href: "#/settings/connections?focus=reconnect",
    },
    "connection sync plaid",
  ),
  entry(
    {
      kind: "setting",
      label: "Customize chart",
      hint: "Setting",
      href: "#/spending?focus=customize",
    },
    "view settings compare",
  ),
  entry(
    { kind: "setting", label: "New rule", hint: "Setting", href: "#/settings/rules?rule=new" },
    "rules add",
  ),
  entry(
    {
      kind: "setting",
      label: "Add category",
      hint: "Setting",
      href: "#/settings/categories?category=new",
    },
    "new",
  ),
];

const categorySettings = (categories: Category[]): Entry[] =>
  categories.flatMap((c) =>
    (["hide", "merge"] as const).map((control) =>
      entry(
        {
          kind: "setting",
          label: `${control === "hide" ? "Hide" : "Merge"} ${c.name} in Categories`,
          hint: "Setting",
          href: `#/settings/categories?category=${encodeURIComponent(c.id)}&focus=${control}`,
        },
        `${control} ${c.name}`,
      ),
    ),
  );

export const paletteKey = (item: PaletteItem): string => `${item.kind}|${item.href}|${item.label}`;

const MAX_RESULTS = 12;
const MAX_TRANSACTIONS = 5;

const matches = (e: Entry, q: string): boolean =>
  squash(`${e.label} ${e.words}`).includes(q) || nearText(q, `${e.label} ${e.words}`);

export const paletteResults = (query: string, data: PaletteData): PaletteItem[] => {
  const q = squash(query);
  if (!q) return PAGES;
  const has = (text: string) => squash(text).includes(q) || nearText(q, text);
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
      (a): PaletteItem => ({
        kind: "account",
        label: a.name,
        hint: "Account",
        href: `#/spending/transactions?acct=${encodeURIComponent(a.id)}`,
      }),
    );
  const paid = titled.map((x) => ({
    ...x,
    person: personOf(coreTransaction(x.t), institutions.get(x.t.accountId) ?? ""),
  }));
  const people = [
    ...new Map(paid.flatMap((x) => (x.person ? [[personKey(x.person), x.person]] : []))).values(),
  ]
    .filter(has)
    .map(
      (name): PaletteItem => ({
        kind: "person",
        label: name,
        hint: "Person",
        href: `#${objectPath({ kind: "person", id: name })}`,
      }),
    );
  const merchants = [
    ...new Map(
      paid
        .filter((x) => !x.row.venmo && !x.person)
        .map((x) => [x.row.title.toLowerCase(), x.row.title]),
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
  const newestFirst = [...titled].sort((a, b) => b.t.date.localeCompare(a.t.date));
  const named = newestFirst.filter(({ t, row }) =>
    has(`${row.title} ${row.memo ?? ""} ${merchantKey(t.merchant)} ${row.venmo ? "venmo" : ""}`),
  );
  const snippet = bankSnippet(query);
  const inBank = new Map(
    newestFirst
      .filter((x) => !named.includes(x))
      .flatMap(({ t }) => {
        const why = snippet(t.rawDescription);
        return why ? [[t.id, why] as const] : [];
      }),
  );
  const found = [...named, ...newestFirst.filter(({ t }) => inBank.has(t.id))]
    .slice(0, MAX_TRANSACTIONS)
    .map(({ t, row }): PaletteItem => {
      const why = inBank.get(t.id);
      return {
        kind: "transaction",
        label: row.title,
        hint: longDay(t.date, data.today),
        amount: { text: formatNet(-t.amountCents), tone: t.amountCents > 0 ? "pos" : "" },
        ...(data.neverPosted?.has(t.id) ? { tag: "Never posted" } : {}),
        ...(why ? { why } : {}),
        href: transactionHref(t.id),
      };
    });
  const commands = commandItems(query, data);
  return [
    ...commands,
    ...PAGES.filter((p) => matches(p, q)),
    ...ACTIONS.filter((a) => matches(a, q)),
    ...categories,
    ...accounts,
    ...[...SETTINGS, ...categorySettings(data.categories ?? [])].filter((e) => matches(e, q)),
    ...people,
    ...merchants,
    ...found,
  ].slice(0, MAX_RESULTS);
};

export const ghostCompletion = (query: string, results: PaletteItem[]): string => {
  const typed = query.toLowerCase();
  if (!typed.trim()) return "";
  const hit = results.find(
    (r) => r.label.length > query.length && r.label.toLowerCase().startsWith(typed),
  );
  return hit ? hit.label : "";
};
