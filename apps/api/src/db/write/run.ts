import {
  type ChangeActor,
  type ChangeRow,
  type Command,
  type CommandError,
  type JsonValue,
  KEPT_TABLE,
  type Op,
  refused,
  type SyncCounts,
  shownPlanRows,
  TOMBSTONES_TABLE,
  wholePlanOps,
} from "@finances/core";
import type { ChangeLog } from "../changes/capture.ts";
import {
  budgetLines,
  editStatements,
  type OpenMonth,
  openMonthOf,
  planMonths,
  writeDown,
} from "./budget.ts";
import {
  checkExpected,
  type Expected,
  guardStatements,
  heldGuards,
  isGuardFailure,
  previewOps,
  ROW_CHANGED,
} from "./preview.ts";
import { opCaptures, readRows } from "./sql.ts";

export interface Grant {
  scopes: readonly string[];
  accountIds: readonly string[] | "all";
}

interface Applied {
  ops: Op[];
  preview: ChangeRow[];
  count: number;
  report?: JsonValue[];
  changeId: string | null;
}

export type CommandOutcome = { ok: true; plan: Applied } | ({ ok: false } & CommandError);

export interface RunOptions {
  dryRun?: boolean;
  actor?: ChangeActor;
  grant?: Grant;
  expected?: Expected;
  sessionId?: string;
  connectionId?: string;
  changeId?: string;
}

export interface CommandRunner {
  run<Input>(command: Command<Input>, raw: unknown, options?: RunOptions): Promise<CommandOutcome>;
}

const SYNC_KINDS = { upsert: "added", update: "updated", delete: "removed" } as const;

const syncCounts = (ops: Op[]): SyncCounts => {
  const counts = { added: 0, updated: 0, removed: 0 };
  for (const op of ops) if (op.table === "transactions") counts[SYNC_KINDS[op.kind]] += 1;
  return counts;
};

const outside = (grant: Grant | undefined, ids: string[]) =>
  !grant || grant.accountIds === "all"
    ? []
    : [...new Set(ids)].filter((id) => !grant.accountIds.includes(id));

export const commandRunner = (
  db: D1Database,
  log: ChangeLog,
  now: () => string,
  openMonth: OpenMonth = openMonthOf(now),
): CommandRunner => ({
  async run(command, raw, options = {}) {
    const { grant, dryRun = false } = options;
    if (grant && !grant.scopes.includes("ledger:write"))
      return refused("insufficient_scope", "this connection can only read");
    const parsed = command.parse(raw);
    if (!parsed.ok) return refused("invalid_input", parsed.error);
    const refs = command.reads(parsed.value);
    const read = await budgetLines(db, planMonths(refs), openMonth());
    const rows = shownPlanRows(refs, await readRows(db, refs), read);
    const blocked = outside(grant, command.accounts?.(rows, parsed.value) ?? []);
    if (blocked.length) {
      const seen = rows.map((r) => (blocked.includes(String(r?.account_id)) ? null : r));
      const without = command.plan(seen, parsed.value, now());
      return without.ok
        ? refused("account_not_allowed", "this connection cannot change that account", {
            account_ids: blocked,
          })
        : without;
    }
    const planned = command.plan(rows, parsed.value, now());
    if (!planned.ok) return planned;
    const budget = await budgetLines(db, planMonths(planned.plan.ops), openMonth());
    const ops = wholePlanOps(planned.plan.ops, budget);
    const down = writeDown(db, budget, planMonths(ops), openMonth());
    const touched = await previewOps(db, ops, down.lines);
    const checked = checkExpected(touched, options.expected ?? {});
    if (!checked.ok) return refused(checked.stale ? "stale" : "invalid_input", checked.message);
    const preview = touched.flatMap((t) => t.rows);
    const records = new Set(
      touched
        .filter((t) => t.def.table !== TOMBSTONES_TABLE && t.def.table !== KEPT_TABLE)
        .map((t) => `${t.def.entity}:${t.entityId}`),
    );
    const result = {
      ops,
      preview,
      count: records.size,
      ...(planned.plan.report ? { report: planned.plan.report } : {}),
    };
    const held = heldGuards(planned.plan.holds ?? []);
    const idle = !touched.length;
    if (dryRun || (idle && !held.length)) return { ok: true, plan: { ...result, changeId: null } };
    const changeId = idle ? null : (options.changeId ?? log.callBatch ?? crypto.randomUUID());
    const guards = guardStatements(db, [...checked.guards, ...held]);
    try {
      if (changeId === null) await db.batch(guards);
      else
        await log.write(opCaptures(ops), editStatements(db, ops, budget), {
          id: changeId,
          first: [...down.statements, ...guards],
          ...(options.actor ? { actor: options.actor } : {}),
          ...(options.sessionId ? { sessionId: options.sessionId } : {}),
          ...(options.connectionId ? { connectionId: options.connectionId } : {}),
          ...(options.actor?.kind === "sync" ? { counts: syncCounts(ops) } : {}),
        });
    } catch (e) {
      if (isGuardFailure(e)) return refused("stale", ROW_CHANGED);
      throw e;
    }
    return { ok: true, plan: { ...result, changeId } };
  },
});
