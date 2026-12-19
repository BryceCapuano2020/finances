import {
  AgentError,
  type ChangeBatch,
  pageLimit,
  paginate,
  readCursor,
  runSummary,
  arg as s,
} from "@finances/core";
import { changeRow, scopedBatch, toRow } from "./changes.ts";
import { PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

export const getRun = readTool({
  name: "get_run",
  title: "Run log",
  description: `A run from start_run: change count, rows changed, undone, and its changes newest first. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ run_id: s.str(), ...PAGING }),
  output: s.obj({
    run_id: s.str(),
    name: s.str(),
    session_id: s.str(),
    started_at: s.timestamp(),
    agent: s.str(),
    last_change_at: s.nullable(s.timestamp()),
    change_count: s.int(0),
    rows_changed: s.int(0),
    undone: s.bool(),
    ...pageOf(changeRow),
  }),
  async run(input, ctx) {
    const found = await ctx.ledger.runOf(input.run_id);
    if (!found)
      throw new AgentError({
        code: "not_found",
        message: `No run ${input.run_id} on this connection`,
        fix: "Call start_run with this run_id first",
      });
    const all = await ctx.ledger.sessionBatches(found.sessionId);
    const scoped = (await Promise.all(all.map(scopedBatch(ctx)))).filter(
      (b): b is ChangeBatch => b !== null,
    );
    const query = JSON.stringify({ run_id: input.run_id });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    return {
      run_id: found.runId,
      name: found.name,
      session_id: found.sessionId,
      started_at: found.startedAt,
      agent: ctx.connection.clientName,
      last_change_at: scoped[0]?.at ?? null,
      ...(({ changeCount, rowsChanged, undone }) => ({
        change_count: changeCount,
        rows_changed: rowsChanged,
        undone,
      }))(runSummary(scoped)),
      ...paginate(
        scoped.slice(offset, offset + limit + 1).map((b) => toRow(b, false, ctx.connection.id)),
        { limit, offset, query },
      ),
    };
  },
});
