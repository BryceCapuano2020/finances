import {
  type ChangeActor,
  type ChangeBatch,
  type ChangeRow,
  type JsonValue,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
} from "@finances/core";
import { accountScope } from "../../account-scope.ts";
import { FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const SCAN_PAGE = 100;
const MAX_DETAIL_ROWS = 50;

const row = s.obj({
  change_id: s.str(),
  at: s.timestamp(),
  actor: s.obj({ kind: s.oneOf(["user", "rule", "sync", "agent"]), name: s.opt(s.str()) }),
  summary: s.str(),
  rows_count: s.int(0),
  tool: s.opt(s.str()),
  session: s.opt(s.str()),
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
  return `${rows.length} ${rows.length === 1 ? "row" : "rows"}${entities.length > 0 ? `: ${entities.join(", ")}` : ""}`;
};

const toRow = (b: ChangeBatch, detailed: boolean) => ({
  change_id: b.id,
  at: b.at,
  actor: {
    kind: b.actor.kind,
    ...(actorName(b.actor) ? { name: actorName(b.actor) as string } : {}),
  },
  summary: b.summary ?? summaryOf(b.rows),
  rows_count: b.rows.length,
  ...(b.tool ? { tool: b.tool } : {}),
  ...(b.sessionId ? { session: b.sessionId } : {}),
  ...(b.connectionId ? { connection_id: b.connectionId } : {}),
  ...(b.undoneBy ? { undone_by: b.undoneBy } : {}),
  ...(b.undoes ? { undoes: b.undoes } : {}),
  ...(detailed
    ? {
        rows: b.rows.slice(0, MAX_DETAIL_ROWS).map((r) => ({
          entity: r.entity,
          entity_id: r.entityId,
          field: r.field,
          before: r.before as JsonValue,
          after: r.after as JsonValue,
          ...(r.label ? { label: r.label } : {}),
        })),
      }
    : {}),
});

export const listChanges = readTool({
  name: "list_changes",
  title: "Change log",
  description: `The change log, newest first, filtered by date, tool or connection. connection is app (changes made in the app, by rules or by sync), this (this connection) or a connection id. Each change can be undone with undo_change using its change_id. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    from: s.opt(s.date()),
    to: s.opt(s.date()),
    tool: s.opt(s.str()),
    session: s.describe(s.opt(s.str()), "Only changes of this session id."),
    connection: s.opt(s.str()),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({ ...pageOf(row) }),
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
    const scope = accountScope(ctx);
    const scoped = async (b: ChangeBatch): Promise<ChangeBatch | null> => {
      const rows = await scope.visible(b.rows);
      if (rows.length === b.rows.length) return b;
      if (!rows.length) return null;
      const { summary: _, ...rest } = b;
      return { ...rest, rows };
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
    return paginate(
      kept.slice(offset, wanted).map((b) => toRow(b, detailed)),
      { limit, offset, query },
    );
  },
});
