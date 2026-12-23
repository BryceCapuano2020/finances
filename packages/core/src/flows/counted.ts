import { isTransfer } from "../categorize/category-kind.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { netTransactions } from "./net.ts";
import { withoutPostedPending } from "./pending.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

const replacedPending = (
  snapshot: Snapshot,
  netted: Transaction[],
  alone: ReadonlySet<string>,
): Set<string> => {
  const ids = new Set(netted.map((t) => t.splitOf ?? t.id));
  const bank = snapshot.transactions.filter((t) => ids.has(t.id));
  const kept = new Set(withoutPostedPending(bank, alone));
  return new Set(bank.filter((t) => !kept.has(t)).map((t) => t.id));
};

// Money between people counts only once it is filed as spending or income. With no category, or a
// transfer one, it cannot be told apart from moving money around.
const countable = (snapshot: Snapshot): Transaction[] => {
  const filed = new Set(snapshot.categories.filter((c) => !isTransfer(c)).map((c) => c.id));
  const alone = new Set(snapshot.older?.unmatched);
  const netted = netTransactions(snapshot);
  const replaced = replacedPending(snapshot, netted, alone);
  const counted = netted.filter(
    (t) =>
      !replaced.has(t.splitOf ?? t.id) && (!isPersonTransfer(t) || filed.has(t.categoryId ?? "")),
  );
  const corrections = snapshot.older?.corrections;
  if (!corrections) return counted;
  return counted.flatMap((t) => {
    const cents = corrections[t.id];
    if (cents === undefined) return [t];
    return cents === null ? [] : [{ ...t, amountCents: cents }];
  });
};

// Every screen figure starts from this list, so a snapshot pays for the pending match once.
const settled = perSnapshot(countable);

export const countedTransactions = (snapshot: Snapshot, withPending = false): Transaction[] =>
  settled(snapshot).filter((t) => withPending || !t.pending);
