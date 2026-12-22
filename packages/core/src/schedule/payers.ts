import type { Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { normalizePayee } from "./payee.ts";

export const payerOf = (t: Transaction): string => normalizePayee(sourceMerchantOf(t));

/** One name stops before the other starts, with one charge of overlap at most. */
export const tookOver = (a: Transaction[], b: Transaction[]): boolean => {
  const [first, then] = (a[0]?.date ?? "") <= (b[0]?.date ?? "") ? [a, b] : [b, a];
  const start = then[0]?.date ?? "";
  return first.filter((t) => t.date >= start).length <= 1;
};

/** Names in groups where no two were ever paid side by side. */
export const oneAfterAnother = <K>(names: [K, Transaction[]][]): K[][] => {
  const groups: [K, Transaction[]][][] = [];
  const byStart = [...names].sort((a, b) =>
    (a[1][0]?.date ?? "").localeCompare(b[1][0]?.date ?? ""),
  );
  for (const name of byStart) {
    const home = groups.find((group) => group.every(([, rows]) => tookOver(rows, name[1])));
    if (home) home.push(name);
    else groups.push([name]);
  }
  return groups.map((group) => group.map(([key]) => key));
};

const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .join(" ")
    .trim()} `;

/** Names whose bank text names somebody else: the bank that sends the money. */
export const carriersAmong = (rows: Transaction[]): Set<string> => {
  const names = [...new Set(rows.map(payerOf))].map((name) => [name, words(name)] as const);
  const carriers = new Set<string>();
  for (const t of rows) {
    const text = words(t.rawDescription);
    const about = names.filter(([, spoken]) => text.includes(spoken)).map(([name]) => name);
    if (about.length && !about.includes(payerOf(t))) carriers.add(payerOf(t));
  }
  return carriers;
};
