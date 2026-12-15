import type { ChangeRecord } from "../changes/types.ts";
import { writeTombstone } from "../sync/tombstone.ts";
import type { Command, Op, RowRef } from "./types.ts";
import { refused } from "./types.ts";
import {
  goalReads,
  parsePatch,
  type TransactionPatch,
  updateTransaction,
} from "./update-transaction.ts";

export const MAX_ROWS_PER_CALL = 500;

export const missingTransactions = (ids: string[]) => ({
  ok: false as const,
  code: "not_found" as const,
  message: `transactions not found: ${ids.join(", ")}`,
});

export interface RowEdit {
  id: string;
  set: TransactionPatch;
  addTags?: string[];
  removeTags?: string[];
  account?: string;
}

export interface TransactionsEdit {
  ids: string[];
  set: TransactionPatch;
  addTags?: string[];
  removeTags?: string[];
  account?: string;
  updates?: RowEdit[];
}

const isIds = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((id) => typeof id === "string" && id !== "");

const isTags = (v: unknown): v is string[] | undefined =>
  v === undefined || (Array.isArray(v) && v.every((id) => typeof id === "string" && id !== ""));

const isAccount = (v: unknown): v is string | undefined =>
  v === undefined || (typeof v === "string" && v !== "");

const record = (v: unknown) =>
  (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;

const editsOf = (edit: TransactionsEdit): RowEdit[] =>
  edit.updates ??
  edit.ids.map((id) => ({
    id,
    set: edit.set,
    ...(edit.addTags ? { addTags: edit.addTags } : {}),
    ...(edit.removeTags ? { removeTags: edit.removeTags } : {}),
    ...(edit.account ? { account: edit.account } : {}),
  }));

const tagged = (e: RowEdit) => e.addTags !== undefined || e.removeTags !== undefined;

const nextTags = (current: ChangeRecord | null, { addTags = [], removeTags = [] }: RowEdit) => {
  const kept = ((current?.tag_ids ?? []) as string[]).filter((t) => !removeTags.includes(t));
  return [...new Set([...kept, ...addTags])].sort();
};

const rowEdit = (raw: unknown): { ok: true; value: RowEdit } | { ok: false; error: string } => {
  const { id, set, addTags, removeTags, account } = record(raw);
  if (typeof id !== "string" || id === "") return { ok: false, error: "each update needs an id" };
  if (!isTags(addTags) || !isTags(removeTags))
    return { ok: false, error: "addTags and removeTags must list tag ids" };
  if (!isAccount(account)) return { ok: false, error: "account must be an account id" };
  const extras = {
    ...(addTags ? { addTags } : {}),
    ...(removeTags ? { removeTags } : {}),
    ...(account ? { account } : {}),
  };
  const empty = Object.keys(record(set)).length === 0 && typeof set === "object" && set !== null;
  if (empty && Object.keys(extras).length) return { ok: true, value: { id, set: {}, ...extras } };
  const checked = parsePatch(set);
  return checked.ok ? { ok: true, value: { id, set: checked.value, ...extras } } : checked;
};

const destinations = (edits: RowEdit[]) => [
  ...new Set(edits.flatMap((e) => (e.account ? [e.account] : []))),
];

const goalsOf = (edits: RowEdit[]) => goalReads(edits.map((e) => e.set.goalId));

export const updateTransactions: Command<TransactionsEdit> = {
  name: "update_transactions",
  object: "transaction",
  destructive: false,

  parse(raw) {
    const { ids, set, addTags, removeTags, account, updates } = record(raw);
    if (updates !== undefined) {
      if (!Array.isArray(updates) || !updates.length)
        return { ok: false, error: "updates must list at least one row" };
      if (updates.length > MAX_ROWS_PER_CALL)
        return { ok: false, error: `at most ${MAX_ROWS_PER_CALL} transactions a call` };
      const edits: RowEdit[] = [];
      for (const u of updates) {
        const parsed = rowEdit(u);
        if (!parsed.ok) return parsed;
        edits.push(parsed.value);
      }
      const seen = new Set(edits.map((e) => e.id));
      if (seen.size !== edits.length) return { ok: false, error: "each id may appear once" };
      return { ok: true, value: { ids: edits.map((e) => e.id), set: {}, updates: edits } };
    }
    if (!isIds(ids)) return { ok: false, error: "ids must list transaction ids" };
    const unique = [...new Set(ids)];
    if (unique.length > MAX_ROWS_PER_CALL)
      return { ok: false, error: `at most ${MAX_ROWS_PER_CALL} transactions a call` };
    const one = rowEdit({ id: unique[0], set, addTags, removeTags, account });
    if (!one.ok) return one;
    const { id: _, set: patch, ...extras } = one.value;
    return { ok: true, value: { ids: unique, set: patch, ...extras } };
  },

  reads(edit) {
    const { ids } = edit;
    const edits = editsOf(edit);
    return [
      ...ids.map((id): RowRef => ({ table: "transactions", key: { id } })),
      ...ids.map((id): RowRef => ({ table: "transaction_overrides", key: { transaction_id: id } })),
      ...(edits.some(tagged)
        ? ids.map((id): RowRef => ({ table: "transaction_tags", key: { transaction_id: id } }))
        : []),
      ...destinations(edits).map((id): RowRef => ({ table: "accounts", key: { id } })),
      ...goalsOf(edits),
    ];
  },

  accounts: (rows, edit) => [
    ...rows
      .slice(0, edit.ids.length)
      .flatMap((r) => (r && typeof r.account_id === "string" ? [r.account_id] : [])),
    ...destinations(editsOf(edit)),
  ],

  plan(rows, edit, now) {
    const { ids } = edit;
    const edits = editsOf(edit);
    const missing = ids.filter((_, i) => !rows[i]);
    if (missing.length) return missingTransactions(missing);
    const withTags = edits.some(tagged);
    const dests = destinations(edits);
    const destStart = (withTags ? 3 : 2) * ids.length;
    const destRows = rows.slice(destStart, destStart + dests.length);
    const goals = goalsOf(edits);
    const goalRows = rows.slice(destStart + dests.length);
    const lostGoals = goals.filter((_, i) => !goalRows[i]).map((g) => g.key.id);
    if (lostGoals.length) return refused("not_found", `goals not found: ${lostGoals.join(", ")}`);
    const goalRow = (id: string | null | undefined) =>
      goalRows[goals.findIndex((g) => g.key.id === id)] ?? null;
    const moving = edits.flatMap((e, i) =>
      e.account && rows[i]?.account_id !== e.account ? [{ e, from: rows[i]?.account_id }] : [],
    );
    const unknown = dests.filter((_, i) => !destRows[i]);
    if (unknown.length) return refused("not_found", `accounts not found: ${unknown.join(", ")}`);
    const ops: Op[] = [];
    const preview = edits.flatMap((e, i) => {
      if (!Object.keys(e.set).length) return [];
      const planned = updateTransaction.plan(
        [rows[i] ?? null, rows[ids.length + i] ?? null, goalRow(e.set.goalId)],
        { id: e.id, set: e.set },
        now,
      );
      if (!planned.ok) return [];
      ops.push(...planned.plan.ops);
      return planned.plan.preview ?? [];
    });
    edits.forEach((e, i) => {
      if (!tagged(e)) return;
      const values = { tag_ids: nextTags(rows[2 * ids.length + i] ?? null, e) };
      ops.push({
        kind: "upsert",
        table: "transaction_tags",
        key: { transaction_id: e.id },
        values,
      });
    });
    for (const { e, from } of moving) {
      ops.push(...writeTombstone(e.id, String(from)));
      ops.push({
        kind: "update",
        table: "transactions",
        key: { id: e.id },
        values: { account_id: e.account as string },
      });
    }
    return { ok: true, plan: { ops, preview } };
  },
};
