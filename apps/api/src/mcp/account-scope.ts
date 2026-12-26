import type { ChangeRow, JsonValue } from "@finances/core";
import { ruleOf } from "./account-rules.ts";
import type { ToolContext } from "./contract.ts";

const OUTSIDE = "outside";
// Same value as PLAID_PREFIX in sources/plaid. MCP code may not import sources.
const PLAID_PREFIX = "plaid:";
const LINKED = ["out_id", "in_id", "charge_id", "payback_id"];

const isRecord = (v: JsonValue): v is Record<string, JsonValue> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const values = (row: ChangeRow, fields: string[]) =>
  [row.before, row.after]
    .filter(isRecord)
    .flatMap((r) => fields.map((f) => r[f]))
    .filter((v): v is string => typeof v === "string");

// The bank JSON sits in a `json` column, as text or as an object. A one-field change holds it alone.
const rawAccounts = (row: ChangeRow): string[] =>
  [row.before, row.after].flatMap((v) => {
    const raw = isRecord(v) ? v.json : row.field === "json" ? v : undefined;
    let parsed: JsonValue | undefined = raw;
    if (typeof raw === "string") {
      try {
        parsed = JSON.parse(raw) as JsonValue;
      } catch {
        return [];
      }
    }
    const id = parsed !== undefined && isRecord(parsed) ? parsed.account_id : undefined;
    return typeof id === "string" ? [`${PLAID_PREFIX}${id}`] : [];
  });

const namedAccounts = (json: JsonValue | undefined): string[] => {
  if (typeof json !== "string") return [];
  const parsed = JSON.parse(json) as { accountIds?: string[]; exceptAccountIds?: string[] };
  return [...(parsed.accountIds ?? []), ...(parsed.exceptAccountIds ?? [])];
};

// The accounts in a stored value: the whole row, or the one changed field.
const listed = (row: ChangeRow, field: string) =>
  [row.before, row.after].flatMap((v) =>
    namedAccounts(isRecord(v) ? v[field] : row.field === field ? v : undefined),
  );

export const accountScope = (ctx: ToolContext) => {
  const cache = new Map<string, Promise<string>>();
  const accountOfTransaction = (id: string) => {
    if (!cache.has(id))
      cache.set(
        id,
        ctx.ledger.transactionById(id).then((t) => t?.accountId ?? OUTSIDE),
      );
    return cache.get(id) as Promise<string>;
  };
  // Accounts a row belongs to. An empty list means the row has none to find, so it is hidden.
  const accountsOf = async (row: ChangeRow): Promise<string[]> => {
    const found = ruleOf(row.entity, row.entityId);
    if (!found || found.rule === "none") return [];
    const id = row.entityId.slice(found.prefix.length);
    switch (found.rule) {
      case "entry":
      case "rule":
      case "filter":
      case "whole":
        return []; // allowsRow decides these
      case "stream":
        return [id.split("|")[1] ?? OUTSIDE];
      case "key":
        return [id.split("|")[0] as string];
      case "column":
        return values(row, ["account_id"]);
      case "raw-json":
        return rawAccounts(row);
      case "links": {
        const ids = values(row, LINKED);
        return ids.length ? Promise.all(ids.map(accountOfTransaction)) : [];
      }
      case "id": {
        const direct = values(row, ["account_id"]);
        return direct.length ? direct : [await accountOfTransaction(id)];
      }
    }
  };
  // A schedule row is allowed in every account it was in, then and now.
  const allowsEntry = async (row: ChangeRow, id: string) =>
    row.accountIds !== undefined &&
    [...row.accountIds, await ctx.ledger.scheduleAccount(id)].every(
      (account) => account === null || ctx.allows(account),
    );
  const allowsRow = async (row: ChangeRow) => {
    const found = ruleOf(row.entity, row.entityId);
    if (found?.rule === "none") return true;
    if (found?.rule === "entry") return allowsEntry(row, row.entityId.slice(found.prefix.length));
    if (found?.rule === "whole") return false;
    if (found?.rule === "rule" || found?.rule === "filter") {
      const id = row.entityId.slice(found.prefix.length);
      const now =
        found.rule === "rule"
          ? (await ctx.ledger.rules()).find((r) => r.id === id)?.criteria.accountIds
          : (await ctx.ledger.savedFilters()).find((f) => f.id === id)?.query.accountIds;
      const named = [
        ...(now ?? []),
        ...listed(row, found.rule === "rule" ? "criteria_json" : "query_json"),
      ];
      return (found.rule === "filter" || named.length > 0) && named.every(ctx.allows);
    }
    const accounts = await accountsOf(row);
    return accounts.length > 0 && accounts.every((id) => ctx.allows(id));
  };
  return {
    async allows(row: ChangeRow) {
      if (ctx.connection.accountIds === "all") return true;
      return allowsRow(row);
    },
    async visible(rows: readonly ChangeRow[]) {
      if (ctx.connection.accountIds === "all") return [...rows];
      const kept = await Promise.all(rows.map((r) => allowsRow(r)));
      return rows.filter((_, i) => kept[i]);
    },
  };
};
