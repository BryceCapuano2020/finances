import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { pairRows } from "../sync/pair-rows.ts";
import { BANK_ID_PREFIX, type MatchableRow } from "../sync/types.ts";
import { perSnapshot } from "./memo.ts";

const IMPORTED_ID_PREFIX = "monarch:";
// How long the feed must run past a charge before its silence says the charge never posted.
const POST_DAYS = 4;

const matchable = (t: Transaction): MatchableRow => ({
  id: t.id,
  date: t.date,
  amount_cents: t.amountCents,
  merchant: t.merchant,
  raw_description: t.rawDescription,
  pending: t.pending,
});

const waiting = (t: Transaction): boolean =>
  t.pending &&
  t.amountCents < 0 &&
  t.countAsSpending === undefined &&
  t.id.startsWith(IMPORTED_ID_PREFIX);

const unposted = (charges: Transaction[], bank: Transaction[]): string[] => {
  const last = bank.reduce<IsoDate>((latest, t) => (t.date > latest ? t.date : latest), "");
  const due = charges.filter((t) => addDays(t.date, POST_DAYS) <= last);
  if (!due.length) return [];
  const { pairs } = pairRows(due.map(matchable), bank.map(matchable), POST_DAYS);
  const paired = new Set(pairs.map((p) => p.left.id));
  return due.filter((t) => !paired.has(t.id)).map((t) => t.id);
};

/**
 * Imported pending charges that will never post: the account has a live bank feed, the feed runs at
 * least 4 days past the charge, and no bank row pairs with it. Nothing stored changes, and the
 * owner including one by hand counts it again.
 */
export const neverPostedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const live = new Set(
    snapshot.accounts.filter((a) => a.source === "plaid" && !a.closedOn).map((a) => a.id),
  );
  const candidates = snapshot.transactions.filter((t) => live.has(t.accountId) && waiting(t));
  const accounts = new Set(candidates.map((t) => t.accountId));
  return new Set(
    [...accounts].flatMap((id) =>
      unposted(
        candidates.filter((t) => t.accountId === id),
        snapshot.transactions.filter((t) => t.accountId === id && t.id.startsWith(BANK_ID_PREFIX)),
      ),
    ),
  );
});
