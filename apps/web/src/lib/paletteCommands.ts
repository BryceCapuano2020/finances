import type { Account, Category } from "@finances/core";
import { nearText } from "./fuzzy.ts";
import { rowTitle, type Transaction } from "./merchant.ts";
import type { PaletteData, PaletteItem } from "./palette.ts";

export type PaletteCommand =
  | { type: "hide-account"; id: string; name: string }
  | { type: "hide-category"; id: string; name: string }
  | { type: "merge-category"; fromId: string; intoId: string; from: string; into: string }
  | {
      type: "recategorize";
      ids: string[];
      categoryId: string;
      merchant: string;
      category: string;
    };

const MAX_ROWS = 500;

const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

const pick = <T>(items: T[], name: (item: T) => string, text: string): T | undefined => {
  const q = squash(text);
  if (!q) return undefined;
  return (
    items.find((i) => squash(name(i)) === q) ??
    items.find((i) => squash(name(i)).includes(q)) ??
    items.find((i) => nearText(q, name(i)))
  );
};

const item = (label: string, hint: string, command: PaletteCommand): PaletteItem => ({
  kind: "setting",
  label,
  hint,
  href: "",
  command,
});

const hideAccount = (text: string, accounts: Account[]): PaletteItem[] => {
  const account = pick(
    accounts.filter((a) => !a.hidden),
    (a) => a.name,
    text,
  );
  return account
    ? [
        item(`Hide account ${account.name}`, "Setting", {
          type: "hide-account",
          id: account.id,
          name: account.name,
        }),
      ]
    : [];
};

const hideCategory = (text: string, categories: Category[]): PaletteItem[] => {
  const category = pick(
    categories.filter((c) => !c.disabled),
    (c) => c.name,
    text,
  );
  return category
    ? [
        item(`Hide ${category.name}`, "Setting", {
          type: "hide-category",
          id: category.id,
          name: category.name,
        }),
      ]
    : [];
};

const mergeCategories = (from: string, into: string, categories: Category[]): PaletteItem[] => {
  const a = pick(categories, (c) => c.name, from);
  const b = pick(categories, (c) => c.name, into);
  return a && b && a.id !== b.id
    ? [
        item(`Merge ${a.name} into ${b.name}`, "Setting", {
          type: "merge-category",
          fromId: a.id,
          intoId: b.id,
          from: a.name,
          into: b.name,
        }),
      ]
    : [];
};

const recategorize = (target: string, category: string, data: PaletteData): PaletteItem[] => {
  const to = pick(data.categories ?? [], (c) => c.name, category);
  if (!to) return [];
  const institutions = new Map((data.accounts ?? []).map((a) => [a.id, a.institution]));
  const titled = data.transactions.map((t: Transaction) => ({
    t,
    title: rowTitle(t, institutions.get(t.accountId) ?? "").title,
  }));
  const merchant = pick([...new Set(titled.map((x) => x.title))], (title) => title, target);
  if (!merchant) return [];
  const ids = titled
    .filter((x) => x.title === merchant)
    .map((x) => x.t.id)
    .slice(0, MAX_ROWS);
  return [
    item(
      `Recategorize ${merchant} to ${to.name}`,
      `${ids.length} ${ids.length === 1 ? "transaction" : "transactions"}`,
      { type: "recategorize", ids, categoryId: to.id, merchant, category: to.name },
    ),
  ];
};

export const commandItems = (query: string, data: PaletteData): PaletteItem[] => {
  const text = query.trim();
  const move = text.match(/^(?:recategori[sz]e|move)\s+(.+?)\s+to\s+(.+)$/i);
  if (move) return recategorize(move[1]!, move[2]!, data);
  const merge = text.match(/^merge\s+(.+?)\s+into\s+(.+)$/i);
  if (merge) return mergeCategories(merge[1]!, merge[2]!, data.categories ?? []);
  const hide = text.match(/^hide\s+(account\s+)?(.+)$/i);
  if (hide) {
    return hide[1]
      ? hideAccount(hide[2]!, data.accounts ?? [])
      : hideCategory(hide[2]!, data.categories ?? []);
  }
  return [];
};
