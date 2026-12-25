import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import type { Command, Op } from "./types.ts";

interface MoveAccountRefs {
  moves: { from: string; to: string }[];
  rule_ids: string[];
  filter_ids: string[];
  schedule_ids?: string[];
}

export const moveAccountRefsArgs: Args = {
  moves: {
    kind: "list",
    of: { kind: "object", fields: { from: { kind: "id" }, to: { kind: "id" } } },
  },
  rule_ids: { kind: "list", of: { kind: "id" } },
  filter_ids: { kind: "list", of: { kind: "id" } },
  schedule_ids: { kind: "list", of: { kind: "id" }, optional: true },
};

export const namingRows = ({
  rule_ids = [],
  filter_ids = [],
}: {
  rule_ids?: string[];
  filter_ids?: string[];
}) => [
  ...rule_ids.map((id) => ({ table: "rules", key: { id }, column: "criteria_json" })),
  ...filter_ids.map((id) => ({ table: "saved_filters", key: { id }, column: "query_json" })),
];

const rowsOf = ({ schedule_ids = [], ...input }: MoveAccountRefs) => [
  ...namingRows(input),
  ...schedule_ids.map((id) => ({ table: "schedule_entries", key: { id }, column: "account_id" })),
];

const renamedAccounts = (json: string, to: Map<string, string[]>) => {
  const parsed = JSON.parse(json) as Record<string, unknown> & {
    accountIds?: string[];
    exceptAccountIds?: string[];
  };
  const lists = (["accountIds", "exceptAccountIds"] as const).flatMap((key) => {
    const ids = parsed[key];
    return ids?.some((id) => to.has(id))
      ? [[key, [...new Set(ids.flatMap((id) => to.get(id) ?? [id]))]]]
      : [];
  });
  return lists.length ? JSON.stringify({ ...parsed, ...Object.fromEntries(lists) }) : null;
};

export const renameOps = (
  rows: (ChangeRecord | null)[],
  refs: ReturnType<typeof namingRows>,
  to: Map<string, string[]>,
): Op[] =>
  refs.flatMap(({ table, key, column }, i): Op[] => {
    const json = rows[i]?.[column];
    const next = typeof json === "string" ? renamedAccounts(json, to) : null;
    return next ? [{ kind: "update", table, key, values: { [column]: next } }] : [];
  });

// Linking gives an account a new id. Rules and saved filters that name the old one move with it.
export const moveAccountRefs: Command<MoveAccountRefs> = {
  name: "move_account_refs",
  object: "rule",
  destructive: false,
  parse: (raw) => validateArgs<MoveAccountRefs>(moveAccountRefsArgs, raw),
  reads: (input) => rowsOf(input).map(({ table, key }) => ({ table, key })),
  accounts: (_, { moves }) => moves.flatMap((m) => [m.from, m.to]),

  plan(rows: (ChangeRecord | null)[], input) {
    const to = new Map(input.moves.map((m) => [m.from, m.to]));
    const lists = new Map(input.moves.map((m) => [m.from, [m.to]]));
    const from = new Map(
      rowsOf(input).map(({ key }, i) => [key.id, rows[i]?.account_id as string | null]),
    );
    const ops = rowsOf(input).flatMap(({ table, key, column }, i): Op[] => {
      const value = rows[i]?.[column];
      if (typeof value !== "string") return [];
      const next =
        column === "account_id" ? (to.get(value) ?? null) : renamedAccounts(value, lists);
      return next === null ? [] : [{ kind: "update", table, key, values: { [column]: next } }];
    });
    const holds = ops.flatMap((op) =>
      op.table === "schedule_entries" && op.kind === "update"
        ? [
            {
              table: op.table,
              key: op.key,
              values: { account_id: from.get(op.key.id as string) ?? null },
            },
          ]
        : [],
    );
    return { ok: true, plan: { ops, holds } };
  },
};
