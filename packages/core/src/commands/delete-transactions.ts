import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { linkReads, linksOf, STATE_WIDTH, stateReads, statesOf } from "../sync/carry.ts";
import { removedByHand } from "../sync/tombstone.ts";
import { type Command, type Op, refused } from "./types.ts";
import { MAX_ROWS_PER_CALL, missingTransactions } from "./update-transactions.ts";

export interface TransactionsDeletion {
  ids: string[];
  unlink?: boolean;
  pair_ids?: string[];
  link_ids?: string[];
}

const list = { kind: "list", of: { kind: "id" }, optional: true } as const;

export const deleteTransactionsArgs: Args = {
  ids: { kind: "list", of: { kind: "id" }, maxItems: MAX_ROWS_PER_CALL },
  unlink: { kind: "boolean", optional: true },
  pair_ids: list,
  link_ids: list,
};

export const deleteTransactions: Command<TransactionsDeletion> = {
  name: "delete_transactions",
  object: "transaction",
  destructive: true,
  parse(raw) {
    const parsed = validateArgs<TransactionsDeletion>(deleteTransactionsArgs, raw);
    if (!parsed.ok) return parsed;
    if (!parsed.value.ids.length) return { ok: false, error: "ids must list transaction ids" };
    return { ok: true, value: { ...parsed.value, ids: [...new Set(parsed.value.ids)] } };
  },
  reads: ({ ids, pair_ids = [], link_ids = [] }) => [
    ...stateReads(ids),
    ...linkReads(pair_ids, link_ids),
  ],
  accounts: (rows, { ids }) =>
    rows
      .slice(0, ids.length)
      .flatMap((r) => (r && typeof r.account_id === "string" ? [r.account_id] : [])),

  plan(rows, input) {
    const { ids, pair_ids = [] } = input;
    const states = statesOf(rows, ids);
    const missing = ids.filter((id) => !states.get(id)?.row);
    if (missing.length) return missingTransactions(missing);
    const links = linksOf(rows.slice(STATE_WIDTH * ids.length), pair_ids.length);
    const live = links.filter(({ row }) => row.dismissed !== 1);
    if (live.length && !input.unlink)
      return refused("linked_row", `${live.length} links tie these transactions to others`, {
        link_ids: live.map(({ row }) => String(row.id)),
      });
    const dropping = (table: string, has: (id: string) => boolean): Op[] =>
      ids.filter(has).map((id) => ({ kind: "delete", table, key: { transaction_id: id } }));
    const ops: Op[] = [
      ...links.map(
        ({ table, row }): Op => ({ kind: "delete", table, key: { id: String(row.id) } }),
      ),
      ...dropping("transaction_overrides", (id) => !!states.get(id)?.override),
      ...dropping("transaction_tags", (id) => !!states.get(id)?.tags.length),
      ...dropping("transaction_flags", (id) => !!states.get(id)?.flag),
      ...dropping("transaction_splits", (id) => !!states.get(id)?.split),
      ...ids.map((id) => removedByHand(states.get(id)?.row as ChangeRecord)),
      ...ids.map((id): Op => ({ kind: "delete", table: "transactions", key: { id } })),
    ];
    return { ok: true, plan: { ops } };
  },
};
