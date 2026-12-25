import type { Snapshot, Transaction } from "../domain.ts";
import { replacedRows } from "../flows/replaced.ts";
import { titleCase, venmoRow, withoutTrailer } from "../review/venmo.ts";

const PERSON_APP = /\b(venmo|zelle|cash ?app)\b/i;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$|_DEPOSIT$|_SAVINGS$/;
const FILLER =
  /^(venmo|zelle|cash|app|payment|pymt|transfer|from|to|money|sent|received|recurring|online)$/i;
const NAME_WORD = /^\p{L}[\p{L}'’.-]*$/u;
const NOT_A_NAME =
  /\b(transfer|xfer|cash ?out|credit|card|debit|deposit|direct|funds|add|interest|verifybank|instant|bank|fee|purchase)\b/i;
const MAX_WORDS = 3;

const nameIn = (line: string): string | null => {
  const words = withoutTrailer(line)
    .split(/[\s*]+/)
    .filter((w) => w !== "" && !FILLER.test(w) && !/\d/.test(w));
  const named = words.length > 0 && words.length <= MAX_WORDS;
  return named && words.every((w) => NAME_WORD.test(w))
    ? words.map((w) => (w === w.toUpperCase() ? titleCase(w) : w)).join(" ")
    : null;
};

export const personOf = (
  tx: Pick<Transaction, "merchant" | "rawDescription" | "notes" | "providerCategory">,
  institution = "",
): string | null => {
  const category = tx.providerCategory ?? "";
  if (!PERSON_APP.test(institution) && !PERSON_APP.test(tx.rawDescription)) return null;
  if (OWN_MONEY.test(category) || (category !== "" && !category.startsWith("TRANSFER_")))
    return null;
  const name = venmoRow(tx, institution)?.person ?? nameIn(tx.rawDescription);
  return name && !NOT_A_NAME.test(name) ? name.replace(/\s+/g, " ").trim() : null;
};

export const personKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

export const personRows = (snapshot: Snapshot, name: string): Transaction[] => {
  const key = personKey(name);
  const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
  const replaced = replacedRows(snapshot);
  return snapshot.transactions
    .filter((t) => {
      const person = replaced.has(t) ? null : personOf(t, institutions.get(t.accountId));
      return person !== null && personKey(person) === key;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
};
