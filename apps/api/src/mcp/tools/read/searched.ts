import { filterTransactions, rowTitle, type Transaction } from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { loadReference } from "./load.ts";

type Query = Parameters<ToolContext["ledger"]["transactions"]>[0];

export const searched = async (
  ctx: ToolContext,
  query: Query,
  bankText = true,
): Promise<Transaction[]> => {
  const { text, ...rest } = query;
  if (!text?.trim()) return ctx.ledger.transactions(query);
  const [stored, every, accounts, { categories }] = await Promise.all([
    ctx.ledger.transactions({ ...query, bankText }),
    ctx.ledger.transactions(rest),
    ctx.ledger.accounts(),
    loadReference(ctx),
  ]);
  const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
  const onList = filterTransactions(every, { text }, categories, {
    bankText,
    titleOf: (t) => rowTitle(t, institutions.get(t.accountId)).title,
  });
  const matched = new Set([...stored, ...onList].map((t) => t.id));
  return every.filter((t) => matched.has(t.id));
};
