import type { ChangeRow } from "@finances/core";
import { defineWriteTool, type Outcome, ok, type ToolContext } from "../../contract.ts";
import { refuse } from "../../plan/command-tool.ts";

const OUTSIDE = "outside";

const accountOf = async (ctx: ToolContext, row: ChangeRow) => {
  if (row.entity === "account") return row.entityId.replace(/^[a-z_]+:/, "").split("|")[0];
  if (row.entity !== "transaction" || row.entityId.includes(":")) return undefined;
  return (await ctx.ledger.transactionById(row.entityId))?.accountId ?? OUTSIDE;
};

const allowed = async (ctx: ToolContext, rows: ChangeRow[]) => {
  if (ctx.connection.accountIds === "all") return true;
  const ids = await Promise.all(rows.map((r) => accountOf(ctx, r)));
  return ids.every((id) => id === undefined || ctx.allows(id));
};

const skippedNote = (skipped: ChangeRow[]) =>
  skipped.length ? `, skipped ${skipped.length} rows edited since` : "";

const preview = async (
  ctx: ToolContext,
  changeId: string,
): Promise<Outcome<{ rows: ChangeRow[]; skipped: ChangeRow[] }>> => {
  if (!ctx.connection.scopes.includes("ledger:write"))
    return refuse("insufficient_scope", "undo_change needs the ledger:write scope");
  const outcome = await ctx.ledger.undoChange(changeId, true);
  if (outcome.kind === "missing") return refuse("not_found", "No change with that id");
  if (outcome.kind === "sync")
    return refuse("sync_not_undoable", "Bank sync changes cannot be undone");
  if (outcome.kind === "undone") return refuse("already_undone", "This change was already undone");
  if (outcome.kind === "stale")
    return refuse("stale", "Every row was edited since this change", {
      details: { entity_ids: outcome.rows.map((r) => r.entityId) },
    });
  if (outcome.kind !== "preview") return refuse("stale", "This change cannot be previewed");
  if (!(await allowed(ctx, outcome.rows)))
    return refuse("account_not_allowed", "This change touches an account outside this connection");
  return ok({ rows: outcome.rows, skipped: outcome.skipped });
};

const records = (rows: ChangeRow[]) => new Set(rows.map((r) => `${r.entity}${r.entityId}`)).size;

export const undoChangeTool = defineWriteTool<{ change_id: string }, string>({
  name: "undo_change",
  title: "Undo change",
  description:
    "Reverses one change, deleted items included. Rows edited since are skipped and reported. An undo is itself a change, so it can be undone too.",
  input: { change_id: { kind: "id" } },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  limits: "exempt",
  async plan(args, ctx) {
    const found = await preview(ctx, args.change_id);
    if (!found.ok) return found;
    const { rows, skipped } = found.value;
    return ok({
      ops: args.change_id,
      preview: rows,
      rows: records(rows),
      summary: `Undid ${records(rows)} rows${skippedNote(skipped)}`,
    });
  },
  async apply(changeId, ctx) {
    const outcome = await ctx.ledger.undoChange(changeId, false);
    return outcome.kind === "done"
      ? ok({ changeId: outcome.batch.id })
      : refuse("stale", "Rows changed while undoing. Preview again");
  },
});
