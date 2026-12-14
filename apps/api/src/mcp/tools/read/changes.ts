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
import { FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const SCAN_PAGE = 100;
const MAX_SCANNED = 5_000;
const MAX_DETAIL_ROWS = 50;

interface Step {
  tool: string;
  summary: string;
  at: string;
}

type Recorded = ChangeBatch & { steps?: Step[]; connectionId?: string };

const row = s.obj({
  change_id: s.str(),
  at: s.timestamp(),
  actor: s.obj({ kind: s.oneOf(["user", "rule", "sync", "agent"]), name: s.opt(s.str()) }),
  summary: s.str(),
  rows_count: s.int(0),
  steps: s.arr(s.obj({ tool: s.str(), summary: s.str(), at: s.timestamp() })),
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

const fromConnection = (b: Recorded, connection: string, clientId: string | undefined): boolean => {
  if (connection === "app") return b.actor.kind !== "agent";
  if (b.actor.kind !== "agent") return false;
  const wanted = connection === "this" ? clientId : connection;
  return b.actor.clientId === wanted || b.connectionId === wanted;
};

const toRow = (b: Recorded, detailed: boolean) => ({
  change_id: b.id,
  at: b.at,
  actor: {
    kind: b.actor.kind,
    ...(actorName(b.actor) ? { name: actorName(b.actor) as string } : {}),
  },
  summary: summaryOf(b.rows),
  rows_count: b.rows.length,
  steps: b.steps ?? [],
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
    const kept: Recorded[] = [];
    let before: number | null = null;
    let scanned = 0;
    while (kept.length < wanted && scanned < MAX_SCANNED) {
      const page = await ctx.ledger.changes(before, SCAN_PAGE);
      scanned += page.batches.length;
      let older = false;
      for (const b of page.batches as Recorded[]) {
        const day = b.at.slice(0, 10);
        if (filters.from && day < filters.from) {
          older = true;
          break;
        }
        if (filters.to && day > filters.to) continue;
        if (filters.connection && !fromConnection(b, filters.connection, ctx.connection.clientId))
          continue;
        if (filters.tool && !b.steps?.some((st) => st.tool === filters.tool)) continue;
        kept.push(b);
      }
      if (older || page.next === null) break;
      before = Number(page.next);
    }
    const detailed = format === "detailed";
    return paginate(
      kept.slice(offset, wanted).map((b) => toRow(b, detailed)),
      { limit, offset, query },
    );
  },
});
