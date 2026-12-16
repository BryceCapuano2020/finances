import { addDays, daysBetween } from "../dates.ts";
import type { Account, PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { venmoRow } from "./venmo.ts";

export interface PaybackMatch {
  chargeId: string;
  paybackId: string;
  memo: boolean;
}

export interface NetCost {
  grossCents: number;
  paybackCents: number;
  netCents: number;
}

export const paybackNet = (
  charge: Pick<Transaction, "id" | "amountCents">,
  links: readonly PaybackLink[],
  byId: ReadonlyMap<string, Pick<Transaction, "amountCents">>,
): NetCost | null => {
  const confirmed = links.filter((l) => l.confirmed && l.chargeId === charge.id);
  if (confirmed.length === 0) return null;
  const grossCents = Math.abs(charge.amountCents);
  const paybackCents = Math.min(
    grossCents,
    confirmed.reduce((sum, l) => sum + (byId.get(l.paybackId)?.amountCents ?? 0), 0),
  );
  return { grossCents, paybackCents, netCents: grossCents - paybackCents };
};

const WINDOW_DAYS = 14;
const MEMO_WINDOW_DAYS = 30;
const MAX_SHARES = 6;
const PERSON_APP = /\b(venmo|zelle|cash ?app)\b/i;
const PERSON_NAME = /^[a-z][a-z'.-]+( [a-z][a-z'.-]+){1,2}$/i;
const MEAL = /\b(dinner|lunch|brunch|breakfast|drinks|pizza|food|coffee)\b/i;
const FOOD_CATEGORY = /restaurant|dining|food|coffee/i;
const APP_WORDS = new Set(["venmo", "zelle", "payment", "from", "cash", "app", "transfer"]);

export const personFor = (tx: Transaction, institution: string): string | null => {
  if (PERSON_APP.test(institution) || PERSON_APP.test(tx.rawDescription)) {
    const row = venmoRow(tx, /venmo/i.test(institution) ? institution : "");
    if (row) return row.person;
    const words = tx.rawDescription.split(/\s+/).filter((w) => !APP_WORDS.has(w.toLowerCase()));
    return PERSON_NAME.test(words.join(" ")) ? words.join(" ") : null;
  }
  if (!/^TRANSFER_IN_/.test(tx.providerCategory ?? "")) return null;
  const name = tx.counterparty ?? tx.merchant;
  return PERSON_NAME.test(name) ? name : null;
};

export const isPersonPayment = (tx: Transaction, accounts: Account[]): boolean =>
  tx.amountCents > 0 &&
  personFor(tx, accounts.find((a) => a.id === tx.accountId)?.institution ?? "") !== null;

const memoWords = (tx: Transaction): string[] =>
  [tx.notes, tx.rawDescription]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !APP_WORDS.has(w));

const memoFits = (credit: Transaction, charge: Transaction, categoryName: string): boolean => {
  const text = `${credit.notes} ${credit.rawDescription}`;
  const haystack = `${charge.merchant} ${categoryName}`.toLowerCase();
  return (
    (MEAL.test(text) && FOOD_CATEGORY.test(categoryName)) ||
    memoWords(credit).some((w) => haystack.includes(w))
  );
};

const shares = (chargeCents: number, creditCents: number): number | null => {
  for (let n = 1; n <= MAX_SHARES; n += 1)
    if (Math.abs(Math.round(chargeCents / n) - creditCents) <= 1) return n;
  return null;
};

const roomLeft = (snapshot: Snapshot, charge: Transaction): number => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const paid = (snapshot.paybackLinks ?? [])
    .filter((l) => l.chargeId === charge.id)
    .reduce((sum, l) => sum + (byId.get(l.paybackId)?.amountCents ?? 0), 0);
  return Math.abs(charge.amountCents) - paid;
};

export const paybackMatch = (snapshot: Snapshot, credit: Transaction): PaybackMatch | null => {
  if (!isPersonPayment(credit, snapshot.accounts)) return null;
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const nearest = addDays(credit.date, -MEMO_WINDOW_DAYS);
  const scored = snapshot.transactions.flatMap((charge) => {
    const category = categories.get(charge.categoryId ?? "");
    if (
      charge.amountCents >= 0 ||
      charge.pending ||
      charge.countAsSpending === false ||
      category?.kind !== "expense" ||
      charge.date > credit.date ||
      charge.date < nearest ||
      roomLeft(snapshot, charge) < credit.amountCents - 1
    )
      return [];
    const n = shares(Math.abs(charge.amountCents), credit.amountCents);
    const memo = memoFits(credit, charge, category.name);
    const days = daysBetween(charge.date, credit.date);
    if (n === null || (days > WINDOW_DAYS && !memo)) return [];
    return [{ charge, memo, score: (memo ? 100 : 0) - n * 10 - days }];
  });
  const best = scored.sort(
    (a, b) => b.score - a.score || b.charge.id.localeCompare(a.charge.id),
  )[0];
  return best ? { chargeId: best.charge.id, paybackId: credit.id, memo: best.memo } : null;
};
