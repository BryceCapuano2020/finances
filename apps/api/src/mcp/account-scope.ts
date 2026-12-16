import type { ChangeRow, JsonValue } from "@finances/core";
import type { ToolContext } from "./contract.ts";

const OUTSIDE = "outside";
const LINKED = ["out_id", "in_id", "charge_id", "payback_id"];
const LINK_ENTITIES = ["transfer_link", "payback_link"];

const isRecord = (v: JsonValue): v is Record<string, JsonValue> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const values = (row: ChangeRow, fields: string[]) =>
  [row.before, row.after]
    .filter(isRecord)
    .flatMap((r) => fields.map((f) => r[f]))
    .filter((v): v is string => typeof v === "string");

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
  const accountsOf = async (row: ChangeRow): Promise<string[]> => {
    const direct = values(row, ["account_id"]);
    if (direct.length) return direct;
    if (row.entity === "account")
      return [row.entityId.replace(/^(balance|statement|plaid_link):/, "").split("|")[0] as string];
    const link = LINK_ENTITIES.includes(row.entity);
    if (row.entity !== "transaction" && !link) return [];
    const ids = link ? values(row, LINKED) : [row.entityId];
    return ids.length ? Promise.all(ids.map(accountOfTransaction)) : [OUTSIDE];
  };
  return {
    async allows(row: ChangeRow) {
      if (ctx.connection.accountIds === "all") return true;
      return (await accountsOf(row)).every((id) => ctx.allows(id));
    },
    async visible(rows: readonly ChangeRow[]) {
      if (ctx.connection.accountIds === "all") return [...rows];
      const kept = await Promise.all(rows.map((r) => this.allows(r)));
      return rows.filter((_, i) => kept[i]);
    },
  };
};
