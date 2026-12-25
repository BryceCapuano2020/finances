import { isTransfer } from "../categorize/category-kind.ts";
import { matchesRule } from "../categorize/match.ts";
import { categoryRuleId } from "../categorize/source.ts";
import { CORRECTION_CATEGORY } from "../commands/correct-balance.ts";
import { daysBetween } from "../dates.ts";
import type { Account, Category, Snapshot, Transaction, TransferPair } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { currentLinks } from "./replaced.ts";

export const MAX_GAP_DAYS = 5;
const CLOSE_GAP_DAYS = 2;
const FAR_GAP_PENALTY = 3;
const NO_TRANSFER_KIND_PENALTY = 3;
const NOT_CREDIT_PENALTY = 2;

interface Candidate {
  out: Transaction;
  into: Transaction;
  score: number;
}

const TRANSFER_PROVIDER =
  /^TRANSFER_(IN|OUT)_ACCOUNT_TRANSFER$|^LOAN_PAYMENTS_CREDIT_CARD_PAYMENT$/;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const pairGapDays = (out: Transaction, into: Transaction): number =>
  Math.abs(daysBetween(out.date, into.date));

const score = (
  out: Transaction,
  into: Transaction,
  categories: Map<string, Category>,
  accounts: Map<string, Account>,
): number => {
  const gap = pairGapDays(out, into);
  const marked = [out, into].some((t) => isTransfer(categories.get(t.categoryId ?? "")));
  const credit = accounts.get(into.accountId)?.type === "credit";
  return (
    gap +
    (gap > CLOSE_GAP_DAYS ? FAR_GAP_PENALTY : 0) +
    (marked ? 0 : NO_TRANSFER_KIND_PENALTY) +
    (credit ? 0 : NOT_CREDIT_PENALTY)
  );
};

const ownName = (a: Account): string => (a.sourceName ?? a.name).toLowerCase();

const optionalName = (a: Account | undefined): string | undefined => a && ownName(a);

const hasTransferSignal = (
  out: Transaction,
  into: Transaction,
  categories: Map<string, Category>,
  accounts: Map<string, Account>,
  ownNames: Set<string>,
): boolean =>
  [out, into].some(
    (t) =>
      isTransfer(categories.get(t.categoryId ?? "")) ||
      TRANSFER_PROVIDER.test(t.providerCategory ?? "") ||
      (t.counterparty !== undefined &&
        ownNames.has(t.counterparty.toLowerCase()) &&
        t.counterparty.toLowerCase() !== optionalName(accounts.get(t.accountId))),
  );

const ruled = (snapshot: Snapshot, t: Transaction): boolean => {
  // Every screen that counts runs this, so a broken rules list must break only the Rules page.
  const rules = snapshot.rules ?? [];
  return (
    categoryRuleId(rules, t) !== null ||
    (t.amountCents > 0 &&
      rules.some((r) => r.actions.paybackCategoryId === t.categoryId && matchesRule(r, t)))
  );
};

// The owner or a rule said this row is spending or income, so only the owner may call it a move.
// A split is always made by hand. A category the bank's code chose says nothing either way.
const filedAsSpendingOrIncome = (
  snapshot: Snapshot,
  t: Transaction,
  categories: Map<string, Category>,
): boolean => {
  const counts = (id: string | null) => {
    const category = categories.get(id ?? "");
    return category !== undefined && !isTransfer(category);
  };
  if (t.splits?.length) return t.splits.some((line) => counts(line.categoryId));
  return counts(t.categoryId) && (t.categoryFromUser === true || ruled(snapshot, t));
};

const candidates = (snapshot: Snapshot, free: Transaction[]): Candidate[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const accounts = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const ownNames = new Set(snapshot.accounts.map(ownName));
  const rejected = new Set(snapshot.rejectedPairIds ?? []);
  const open = free.filter((t) => !filedAsSpendingOrIncome(snapshot, t, categories));
  const outflows = open.filter((t) => t.amountCents < 0);
  const inflows = open.filter((t) => t.amountCents > 0);
  const inflowsByCents = new Map<number, Transaction[]>();
  for (const into of inflows) {
    const same = inflowsByCents.get(into.amountCents) ?? [];
    same.push(into);
    inflowsByCents.set(into.amountCents, same);
  }
  return outflows.flatMap((out) =>
    (inflowsByCents.get(-out.amountCents) ?? [])
      .filter(
        (into) =>
          into.amountCents === -out.amountCents &&
          into.accountId !== out.accountId &&
          pairGapDays(out, into) <= MAX_GAP_DAYS &&
          !rejected.has(pairId(out.id, into.id)) &&
          hasTransferSignal(out, into, categories, accounts, ownNames),
      )
      .map((into) => ({ out, into, score: score(out, into, categories, accounts) })),
  );
};

export const pairId = (outId: string, inId: string): string => `pair:${outId}:${inId}`;

const byScoreThenIds = (a: Candidate, b: Candidate): number =>
  a.score - b.score || compare(a.out.id, b.out.id) || compare(a.into.id, b.into.id);

export const findTransferPairs = perSnapshot((snapshot: Snapshot): TransferPair[] => {
  const confirmed = (snapshot.transferPairs ?? []).filter((p) => p.confirmed);
  const linked = currentLinks(snapshot);
  const taken = new Set([
    ...confirmed.flatMap((p) => [p.outId, p.inId]),
    ...linked.flatMap((l) => [l.chargeId, l.paybackId]),
  ]);
  const alone = new Set(snapshot.older?.unmatched);
  const free = snapshot.transactions.filter(
    (t) =>
      !t.pending && !taken.has(t.id) && !alone.has(t.id) && t.categoryId !== CORRECTION_CATEGORY,
  );
  const auto: TransferPair[] = [];
  for (const { out, into } of candidates(snapshot, free).sort(byScoreThenIds)) {
    if (taken.has(out.id) || taken.has(into.id)) continue;
    taken.add(out.id);
    taken.add(into.id);
    auto.push({ id: pairId(out.id, into.id), outId: out.id, inId: into.id, confirmed: false });
  }
  return [...confirmed, ...auto];
});
