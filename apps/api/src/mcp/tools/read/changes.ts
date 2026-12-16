import {
  type ChangeActor,
  type ChangeBatch,
  type ChangeRow,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
} from "@finances/core";
import { TRACKED } from "../../../db/changes/tracked.ts";
import { accountScope } from "../../account-scope.ts";
import type { ToolContext } from "../../contract.ts";
import { counted, countRecords, shownRows } from "../../rows.ts";
import { FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const SCAN_PAGE = 100;
const MAX_DETAIL_ROWS = 50;

export const changeRow = s.obj({
  change_id: s.str(),
  at: s.timestamp(),
  actor: s.obj({ kind: s.oneOf(["user", "rule", "sync", "agent"]), name: s.opt(s.str()) }),
  summary: s.str(),
  rows_count: s.int(0),
  tool: s.opt(s.str()),
  counts_by_kind: s.opt(s.json()),
  session: s.opt(s.str()),
  run_id: s.opt(s.str()),
  run_name: s.opt(s.str()),
  connection_id: s.opt(s.str()),
  undone_by: s.opt(s.str()),
  undoes: s.opt(s.str()),
  rows: s.opt(
    s.arr(
      s.obj({
        entity: s.str(),
        entity_id: s.str(),
        field: s.str(),
        before: s.json(),
        after: s.json(),
        label: s.opt(s.str()),
      }),
    ),
  ),
});

const actorName = (actor: ChangeActor): string | undefined =>
  actor.kind === "agent" || actor.kind === "rule"
    ? actor.name
    : actor.kind === "sync"
      ? actor.source
      : undefined;

const summaryOf = (rows: readonly ChangeRow[]): string => {
  const entities = [...new Set(rows.map((r) => r.entity))];
  const count = countRecords(rows);
  return `${counted(count, "row")}${entities.length > 0 ? `: ${entities.join(", ")}` : ""}`;
};

const COUNTED_TOOLS = /^(merge|delete)_/;

const LINKED_KINDS = new Set(
  TRACKED.flatMap((t) => (t.prefix ? [t.prefix.replace(/:$/, "")] : [])),
);

const kindOf = (r: ChangeRow) => {
  const prefix = r.entityId.split(":")[0] ?? "";
  return r.entityId.includes(":") && LINKED_KINDS.has(prefix) ? prefix : r.entity;
};

const removedTransactions = (rows: readonly ChangeRow[]) =>
  new Set(
    rows
      .filter((r) => kindOf(r) === "transaction" && r.field === "*" && r.after === null)
      .map((r) => r.entityId),
  ).size;

const rowsCount = (b: ChangeBatch) =>
  b.tool === "merge_transactions" ? removedTransactions(b.rows) : countRecords(b.rows);

const countsByKind = (rows: readonly ChangeRow[]) => {
  const records = new Map(rows.map((r) => [`${r.entity}:${r.entityId}`, kindOf(r)]));
  const counts: Record<string, number> = {};
  for (const kind of records.values()) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
};

export const toRow = (b: ChangeBatch, detailed: boolean, connectionId: string) => ({
  change_id: b.id,
  at: b.at,
  actor: {
    kind: b.actor.kind,
    ...(actorName(b.actor) ? { name: actorName(b.actor) as string } : {}),
  },
  summary: b.summary ?? summaryOf(b.rows),
  rows_count: rowsCount(b),
  ...(b.tool ? { tool: b.tool } : {}),
  ...(b.tool && COUNTED_TOOLS.test(b.tool) ? { counts_by_kind: countsByKind(b.rows) } : {}),
  ...(b.sessionId ? { session: b.sessionId } : {}),
  ...(b.run && b.connectionId === connectionId ? { run_id: b.run.id, run_name: b.run.name } : {}),
  ...(b.connectionId ? { connection_id: b.connectionId } : {}),
  ...(b.undoneBy ? { undone_by: b.undoneBy } : {}),
  ...(b.undoes ? { undoes: b.undoes } : {}),
  ...(detailed
    ? {
        rows: shownRows(b.rows).slice(0, MAX_DETAIL_ROWS),
      }
    : {}),
});

export const scopedBatch =
  (ctx: ToolContext) =>
  async (b: ChangeBatch): Promise<ChangeBatch | null> => {
    const rows = await accountScope(ctx).visible(b.rows);
    if (rows.length === b.rows.length) return b;
    if (!rows.length) return null;
    const { summary: _, ...rest } = b;
    return { ...rest, rows };
  };

export const listChanges = readTool({
  name: "list_changes",
  title: "Change log",
  description: `The change log, newest first. connection is app (the app, rules and sync), this, or a connection id. Undo a change with undo_change and its change_id. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    from: s.opt(s.date()),
    to: s.opt(s.date()),
    tool: s.opt(s.str()),
    session: s.describe(s.opt(s.str()), "Only changes of this session id."),
    connection: s.opt(s.str()),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({ ...pageOf(changeRow) }),
  async run(input, ctx) {
    const { cursor, limit: asked, response_format: format, ...filters } = input;
    const query = JSON.stringify(filters);
    const offset = readCursor(cursor, query);
    const limit = pageLimit(asked);
    const wanted = offset + limit + 1;
    const filter = {
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
      ...(filters.tool ? { tool: filters.tool } : {}),
      ...(filters.session ? { sessionId: filters.session } : {}),
      ...(filters.connection
        ? { connection: filters.connection === "this" ? ctx.connection.id : filters.connection }
        : {}),
    };
    const scoped = scopedBatch(ctx);
    const kept: ChangeBatch[] = [];
    let before: number | null = null;
    while (kept.length < wanted) {
      const page = await ctx.ledger.changes(
        before,
        Math.min(SCAN_PAGE, wanted - kept.length),
        filter,
      );
      const visible = await Promise.all(page.batches.map(scoped));
      kept.push(...visible.filter((b): b is ChangeBatch => b !== null));
      if (page.next === null) break;
      before = Number(page.next);
    }
    const detailed = format === "detailed";
    return paginate(
      kept.slice(offset, wanted).map((b) => toRow(b, detailed, ctx.connection.id)),
      { limit, offset, query },
    );
  },
});
