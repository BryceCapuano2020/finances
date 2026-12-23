import { type Args, validateArgs } from "../objects/args.ts";
import { adjustOps, adjustSplit } from "../splits/amount-change.ts";
import { bankRows, ids } from "../sync/args.ts";
import {
  dropState,
  emptySteps,
  linkReads,
  linksOf,
  moveState,
  orderedOps,
  relink,
  STATE_WIDTH,
  stateReads,
  statesOf,
} from "../sync/carry.ts";
import { bankChanged, bankValues, insertValues, postedValues } from "../sync/fields.ts";
import { keepEdits, overLeft } from "../sync/kept.ts";
import { tombstoned, tombstoneReads, writeTombstone } from "../sync/tombstone.ts";
import type { ApplyBankChanges } from "../sync/types.ts";
import type { Command } from "./types.ts";

export const applyBankChangesArgs: Args = {
  item_id: { kind: "id" },
  rows: bankRows,
  removed: ids,
  pair_ids: ids,
  link_ids: ids,
  hand: {
    kind: "list",
    of: {
      kind: "object",
      fields: { id: { kind: "id" }, fields: { kind: "list", of: { kind: "text" } } },
    },
    optional: true,
  },
};

const touchedIds = (input: ApplyBankChanges) => [
  ...new Set([
    ...input.rows.map((r) => r.id),
    ...input.rows.flatMap((r) => (r.pending_transaction_id ? [r.pending_transaction_id] : [])),
    ...input.removed,
  ]),
];

export const applyBankChanges: Command<ApplyBankChanges> = {
  name: "apply_bank_changes",
  object: "transaction",
  destructive: true,
  parse: (raw) => validateArgs<ApplyBankChanges>(applyBankChangesArgs, raw),
  reads: (input) => [
    ...stateReads(touchedIds(input)),
    ...tombstoneReads(touchedIds(input)),
    ...linkReads(input.pair_ids, input.link_ids),
  ],

  plan(rows, input, now) {
    const touched = touchedIds(input);
    const states = statesOf(rows, touched);
    const gone = tombstoned(
      rows.slice(STATE_WIDTH * touched.length, (STATE_WIDTH + 1) * touched.length),
      touched,
    );
    const links = linksOf(rows.slice((STATE_WIDTH + 1) * touched.length), input.pair_ids.length);
    const steps = emptySteps();
    const renamed = new Map<string, string>();
    const dropped = new Set<string>();
    for (const row of input.rows) {
      const current = states.get(row.id)?.row;
      if (gone.has(row.id)) continue;
      if (current) {
        if (bankChanged(current, row))
          steps.insert.push({
            kind: "update",
            table: "transactions",
            key: { id: row.id },
            values: bankValues(row),
          });
        const state = states.get(row.id);
        if (state)
          steps.insert.push(
            ...adjustOps(
              row.id,
              state.split,
              adjustSplit(
                state.split,
                state.override,
                current,
                Number(current.amount_cents),
                row.amount_cents,
                now,
              ),
            ),
          );
        continue;
      }
      if (row.pending_transaction_id && gone.has(row.pending_transaction_id)) {
        steps.attach.push(...writeTombstone(row.id, row.account_id));
        continue;
      }
      const pending = row.pending_transaction_id
        ? states.get(row.pending_transaction_id)
        : undefined;
      const hand = input.hand?.find((h) => h.id === row.id)?.fields;
      const source = pending?.row ? overLeft(pending, states.get(row.id), hand) : undefined;
      steps.insert.push({
        kind: "upsert",
        table: "transactions",
        key: { id: row.id },
        values: source?.row ? postedValues(row, source.row, source.override) : insertValues(row),
      });
      if (!source) continue;
      if (pending?.split && !source.split)
        steps.detach.push({
          kind: "delete",
          table: "transaction_splits",
          key: { transaction_id: source.id },
        });
      moveState(source, row.id, steps, { cents: row.amount_cents, now });
      renamed.set(source.id, row.id);
    }
    for (const id of input.removed) {
      const state = states.get(id);
      if (renamed.has(id) || !state?.row) continue;
      if (state.row.pending === 1) steps.attach.push(keepEdits(state));
      dropState(state, steps);
      dropped.add(id);
    }
    relink(links, renamed, dropped, steps);
    return { ok: true, plan: { ops: orderedOps(steps) } };
  },
};
