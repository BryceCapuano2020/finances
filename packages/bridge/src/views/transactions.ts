import {
  accountDisplayName,
  filterTransactions,
  reviewQueue,
  type Transaction,
  withoutPostedPending,
} from "@finances/core";
import { findRow } from "../edits.ts";
import { text } from "../input.ts";
import { presented, type View, type ViewContext } from "./context.ts";
import { period } from "./period.ts";
import { listRows, plainRows } from "./rows.ts";

const newestFirst = (a: Transaction, b: Transaction) =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

export const listed = (context: ViewContext, from: string, to: string): Transaction[] => {
  const snapshot = presented(context);
  const posted = withoutPostedPending(snapshot.transactions);
  return filterTransactions(posted, { from, to }, snapshot.categories).sort(newestFirst);
};

export const queued = (context: ViewContext): Transaction[] =>
  reviewQueue(presented(context)).map((item) => item.transaction);

export const transactions: View = (context, params) => {
  const { start, end } = period(params);
  return { rows: listRows(context, listed(context, start, end)) };
};

export const review: View = (context) => ({ rows: plainRows(context, queued(context)) });

export const transaction: View = (context, params) => {
  const found = findRow(context.snapshot, text(params, "id"));
  if (!found) return { transaction: null };
  const account = context.snapshot.accounts.find((a) => a.id === found.accountId);
  return {
    transaction: {
      ...plainRows(context, [found])[0],
      account: account ? accountDisplayName(account) : "",
      reviewed: found.reviewed,
      statement: found.rawDescription,
      notes: found.notes,
    },
  };
};
