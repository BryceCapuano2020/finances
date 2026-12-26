import { type ChangeBatch, type ChangeRow, RELINK } from "@finances/core";
import { DEPENDS } from "../../../db/write/preview.ts";
import { accountScope } from "../../account-scope.ts";
import { defineWriteTool, type Outcome, ok, type ToolContext } from "../../contract.ts";
import { refuse } from "../../plan/command-tool.ts";
import { counted, countRecords } from "../../rows.ts";

const skippedNote = (skipped: ChangeRow[]) =>
  skipped.length ? `, skipped ${counted(skipped.length, "row")} edited since` : "";

type Preview = Outcome<{ rows: ChangeRow[]; skipped: ChangeRow[] }>;

const inOthersRun = (ctx: ToolContext, batch: ChangeBatch) =>
  !!batch.runOwner && batch.runOwner !== ctx.connection.id;

const seesAll = async (ctx: ToolContext, batch: ChangeBatch) =>
  (await accountScope(ctx).visible(batch.rows)).length === batch.rows.length;

const batchInScope = async (ctx: ToolContext, batch: ChangeBatch) =>
  !inOthersRun(ctx, batch) && seesAll(ctx, batch);

const allInScope = async (ctx: ToolContext, batches: ChangeBatch[]) =>
  (await Promise.all(batches.map((b) => batchInScope(ctx, b)))).every(Boolean);

const changesInScope = async (ctx: ToolContext, ids: string[]) => {
  const found = await ctx.ledger.changeBatches(ids);
  return found.length === new Set(ids).size && (await allInScope(ctx, found));
};

const othersRun = async (ctx: ToolContext, id: string) => {
  const [batch] = await ctx.ledger.changeBatches([id]);
  if (!batch || !inOthersRun(ctx, batch)) return null;
  return (await seesAll(ctx, batch))
    ? refuse("not_found", "That change belongs to another assistant's run", {
        fix: "Ask the owner to undo it on the Activity screen",
      })
    : null;
};

const preview = async (ctx: ToolContext, changeId: string): Promise<Preview> => {
  if (!(await changesInScope(ctx, [changeId])))
    return (await othersRun(ctx, changeId)) ?? refuse("not_found", "No change with that id");
  const outcome = await ctx.ledger.undoChange(changeId, true);
  if (outcome.kind === "missing") return refuse("not_found", "No change with that id");
  if (outcome.kind === "relink") return refuse("sync_not_undoable", RELINK);
  if (outcome.kind === "sync")
    return refuse("sync_not_undoable", "Bank sync changes cannot be undone");
  if (outcome.kind === "undone") return refuse("already_undone", "This change was already undone");
  if (outcome.kind === "stale")
    return refuse("stale", "Every row was edited since this change", {
      details: { entity_ids: outcome.rows.map((r) => r.entityId) },
    });
  if (outcome.kind !== "preview") return refuse("stale", "This change cannot be previewed");
  return ok({ rows: outcome.rows, skipped: outcome.skipped });
};

const previewGroup = async (ctx: ToolContext, ids: string[]): Promise<Preview> => {
  if (!(await changesInScope(ctx, ids)))
    return refuse("not_found", "No change with one of those ids");
  const outcome = await ctx.ledger.undoGroup(ids, true);
  if (outcome.kind === "missing") return refuse("not_found", "No change with one of those ids");
  if (outcome.kind === "relink") return refuse("sync_not_undoable", RELINK);
  if (outcome.kind === "sync")
    return refuse("sync_not_undoable", "Bank sync changes cannot be undone");
  if (outcome.kind === "undone")
    return refuse("already_undone", "These changes were already undone");
  if (outcome.kind === "stale")
    return refuse("stale", "Every row was edited since these changes", {
      details: { entity_ids: outcome.rows.map((r) => r.entityId) },
    });
  if (outcome.kind !== "preview") return refuse("stale", "These changes cannot be previewed");
  return ok({ rows: outcome.rows, skipped: outcome.skipped });
};

const previewSession = async (ctx: ToolContext, sessionId: string): Promise<Preview> => {
  const batches = await ctx.ledger.sessionBatches(sessionId);
  if (!batches.length || !(await allInScope(ctx, batches)))
    return refuse("not_found", "No session with that id");
  const outcome = await ctx.ledger.undoSession(sessionId, { dryRun: true });
  if (outcome.kind === "missing") return refuse("not_found", "No session with that id");
  if (outcome.kind === "relink") return refuse("sync_not_undoable", RELINK);
  if (outcome.kind === "sync")
    return refuse("sync_not_undoable", "Bank sync sessions cannot be undone here");
  if (outcome.kind === "undone") return refuse("already_undone", "This session was already undone");
  if (outcome.kind === "stale") return refuse("stale", "Every row was edited since this session");
  if (outcome.kind !== "preview") return refuse("stale", "This session cannot be previewed");
  return ok({ rows: outcome.rows, skipped: outcome.skipped });
};

interface Target {
  change_id?: string;
  change_ids?: string[];
  session_id?: string;
}

const targetOf = (args: Target) =>
  args.session_id
    ? ({ kind: "session", id: args.session_id } as const)
    : args.change_ids?.length
      ? ({ kind: "group", ids: args.change_ids } as const)
      : ({ kind: "change", id: args.change_id as string } as const);

type UndoOps = ReturnType<typeof targetOf>;

export const undoChangeTool = defineWriteTool<Target, UndoOps>({
  name: "undo_change",
  title: "Undo change",
  description:
    "Reverses one change, a whole session or run with session_id, or a list with change_ids as one batch. Deleted items come back. Rows edited since are skipped and reported. An undo is itself a change. Bank sync changes are refused.",
  input: {
    change_id: { kind: "id", optional: true },
    change_ids: { kind: "list", of: { kind: "id" }, optional: true },
    session_id: { kind: "id", optional: true },
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  limits: "exempt",
  async plan(args, ctx) {
    const given = [
      args.change_id,
      args.change_ids?.length ? args.change_ids : undefined,
      args.session_id,
    ];
    if (given.filter(Boolean).length !== 1)
      return refuse("invalid_input", "Give exactly one of change_id, change_ids or session_id");
    const target = targetOf(args);
    const found =
      target.kind === "session"
        ? await previewSession(ctx, target.id)
        : target.kind === "group"
          ? await previewGroup(ctx, target.ids)
          : await preview(ctx, target.id);
    if (!found.ok) return found;
    const { rows, skipped } = found.value;
    return ok({
      ops: target,
      preview: rows,
      rows: countRecords(rows),
      summary: `Undid ${counted(countRecords(rows), "row")}${skippedNote(skipped)}`,
    });
  },
  async apply(target, ctx) {
    const stale = (outcome: { kind: string; depends?: true }) =>
      refuse("stale", outcome.depends ? DEPENDS : "Rows changed while undoing. Preview again");
    const missing = refuse("not_found", "No change with that id");
    if (target.kind === "change") {
      if (!(await changesInScope(ctx, [target.id]))) return missing;
      const outcome = await ctx.ledger.undoChange(target.id, false);
      return outcome.kind === "done" ? ok({ changeId: outcome.batch.id }) : stale(outcome);
    }
    if (target.kind === "group") {
      if (!(await changesInScope(ctx, target.ids))) return missing;
      const outcome = await ctx.ledger.undoGroup(target.ids);
      return outcome.kind === "done" ? ok({ changeId: outcome.batch.id }) : stale(outcome);
    }
    const outcome = await ctx.ledger.undoSession(target.id, {
      allowBatch: (batch) => batchInScope(ctx, batch),
    });
    if (outcome.kind === "missing") return missing;
    return outcome.kind === "done"
      ? ok({ changeId: outcome.batches[0]?.id ?? null })
      : stale(outcome);
  },
});
