import type { Snapshot, Transaction } from "../domain.ts";
import { netTransactions } from "./net.ts";
import { withoutPostedPending } from "./pending.ts";

const PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
const OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;

const isPersonTransfer = (t: Transaction): boolean =>
  PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");

export const countedTransactions = (snapshot: Snapshot, withPending = false): Transaction[] =>
  withoutPostedPending(netTransactions(snapshot)).filter(
    (t) => (withPending || !t.pending) && !isPersonTransfer(t),
  );
