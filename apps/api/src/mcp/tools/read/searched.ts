import { rowTitle, type Transaction } from "@finances/core";
import type { ToolContext } from "../../contract.ts";

type Query = Parameters<ToolContext["ledger"]["transactions"]>[0];

export const searched = async (ctx: ToolContext, query: Query): Promise<Transaction[]> => {
  const { text, ...rest } = query;
  if (!text) return ctx.ledger.transactions(rest);
  const [stored, every, accounts] = await Promise.all([
    ctx.ledger.transactions(query),
    ctx.ledger.transactions(rest),
    ctx.ledger.accounts(),
  ]);
  const matched = new Set(stored.map((t) => t.id));
  const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
  const needle = text.trim().toLowerCase();
  const titled = (t: Transaction) =>
    rowTitle(t, institutions.get(t.accountId)).title.toLowerCase().includes(needle);
  return every.filter((t) => matched.has(t.id) || titled(t));
};
