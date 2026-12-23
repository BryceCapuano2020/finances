import { isExcluded } from "../budget/spend.ts";
import { isTransfer } from "../categorize/category-kind.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { netRows } from "./net.ts";
import { neverPostedIds } from "./never-posted.ts";
import { withoutPostedPending } from "./pending.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

// Money between people counts only once it is filed as spending or income. With no category, or a
// transfer one, it cannot be told apart from moving money around.
const countable = (snapshot: Snapshot): Transaction[] => {
  const filed = new Set(snapshot.categories.filter((c) => !isTransfer(c)).map((c) => c.id));
  const unposted = neverPostedIds(snapshot);
  const rows = snapshot.transactions.filter(
    (t) => !t.pending || !(isExcluded(t) || unposted.has(t.id)),
  );
  const current = withoutPostedPending(rows, new Set(snapshot.older?.unmatched));
  const counted = netRows(snapshot, current).filter(
    (t) => !isPersonTransfer(t) || filed.has(t.categoryId ?? ""),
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
