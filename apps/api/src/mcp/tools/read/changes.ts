import {
  type ChangeActor,
  type ChangeBatch,
  type ChangeRow,
  invalidInput,
  movedCents,
  OBJECT_KINDS,
  pageLimit,
  paginate,
  readCursor,
  runCounts,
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
  moved_cents: s.opt(s.cents()),
  sync_counts: s.opt(s.obj({ added: s.int(0), updated: s.int(0), removed: s.int(0) })),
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
  more_rows: s.opt(s.bool()),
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

const movedOf = (b: ChangeBatch) => {
  const cents = b.actor.kind === "sync" ? null : movedCents(b);
  return cents === null ? {} : { moved_cents: cents };
};

export const toRow = (b: ChangeBatch, detailed: boolean, connectionId: string, skip = 0) => ({
  ...movedOf(b),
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
        rows: shownRows(b.rows).slice(skip, skip + MAX_DETAIL_ROWS),
        ...(shownRows(b.rows).length > skip + MAX_DETAIL_ROWS ? { more_rows: true } : {}),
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

const SESSION_BATCHES = 200;

const syncCounts = (ctx: ToolContext) => {
  const sessions = new Map<string, Promise<ReturnType<typeof runCounts>>>();
  return async (b: ChangeBatch) => {
    const { sessionId } = b;
    if (b.actor.kind !== "sync" || b.undoes || !sessionId) return {};
    if (ctx.connection.accountIds !== "all") return {};
    const run =
      sessions.get(sessionId) ??
      ctx.ledger
        .changes(null, SESSION_BATCHES, { sessionId })
        .then((page) =>
          runCounts(page.batches.filter((x) => x.actor.kind === "sync" && !x.undoes)),
        );
    sessions.set(sessionId, run);
    return { sync_counts: await run };
  };
};

export const listChanges = readTool({
  name: "list_changes",
  title: "Change log",
  description: `Change log, newest first. sync_counts is a whole run's, on each of its rows. connection is app (app, rules, sync), this, or a connection id. Undo with undo_change. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    from: s.opt(s.date()),
    to: s.opt(s.date()),
    tool: s.opt(s.str()),
    session: s.describe(s.opt(s.str()), "Only changes of this session id."),
    connection: s.opt(s.str()),
    object: s.describe(s.opt(s.oneOf(OBJECT_KINDS)), "With object_id, one object's changes"),
    object_id: s.opt(s.str()),
    row_offset: s.describe(s.opt(s.int(0)), "Detailed rows to skip, 50 a call"),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({ ...pageOf(changeRow) }),
  async run(input, ctx) {
    const { cursor, limit: asked, response_format: format, row_offset: skip, ...filters } = input;
    const { object: kind, object_id: id } = filters;
    if (!kind !== !id)
      throw invalidInput("give both object and object_id", "Pass the two together.", {
        object: "transaction",
        object_id: "manual:abc",
      });
    const query = JSON.stringify(filters);
    const offset = readCursor(cursor, query);
    const limit = pageLimit(asked);
    const wanted = offset + limit + 1;
    const filter = {
      ...(kind && id ? { object: { kind, id } } : {}),
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
      ...(filters.tool ? { tool: filters.tool } : {}),
      ...(filters.session ? { sessionId: filters.session } : {}),
      ...(filters.connection
        ? { connection: filters.connection === "this" ? ctx.connection.id : filters.connection }
        : {}),
    };
    const unseen = kind && ctx.connection.accountIds !== "all";
    const narrow = scopedBatch(ctx);
    const scoped = async (b: ChangeBatch) => {
      const { summary: _, ...rest } = b;
      return narrow(unseen ? rest : b);
    };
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
    const counted = syncCounts(ctx);
    const rows = await Promise.all(
      kept.slice(offset, wanted).map(async (b) => ({
        ...toRow(b, detailed, ctx.connection.id, skip),
        ...(await counted(b)),
      })),
    );
    return paginate(rows, { limit, offset, query });
  },
});
