import type { Snapshot, Transaction } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { netTransactions } from "./net.ts";
import { withoutPostedPending } from "./pending.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

/** A payment to or from a person. It never counts, so the list shows it muted. Income does count. */
export const isPersonTransfer = (t: { providerCategory?: string | undefined }): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

// Every screen figure starts from this list, so a snapshot pays for the pending match once.
const settled = perSnapshot((snapshot: Snapshot) =>
  withoutPostedPending(netTransactions(snapshot)),
);

export const countedTransactions = (snapshot: Snapshot, withPending = false): Transaction[] =>
  settled(snapshot).filter((t) => (withPending || !t.pending) && !isPersonTransfer(t));
