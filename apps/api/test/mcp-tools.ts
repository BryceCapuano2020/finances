import { argOf, transactionObject } from "@finances/core";
import { defineTool, defineWriteTool, ok } from "../src/mcp/contract.ts";

export const ping = defineTool<Record<string, never>, { accounts: number }>({
  name: "ping",
  title: "Ping",
  description: "Checks the connection and returns how many accounts the agent can see.",
  input: {},
  output: { accounts: { kind: "integer", min: 0 } },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  run: async (_input, ctx) => ok({ accounts: (await ctx.ledger.accounts()).length }),
});

export const applied: { rows: number; sessionId: string }[] = [];

export const testWrite = defineWriteTool<{ rows: number; note: string }, number>({
  name: "test_write",
  title: "Test write",
  description: "Changes a given number of synthetic rows.",
  input: {
    rows: { kind: "integer", min: 0, max: 10_000 },
    note: argOf(transactionObject.properties.notes),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  limits: "counted",
  plan: async ({ rows, note }) =>
    ok({
      ops: rows,
      rows,
      summary: `Set notes on ${rows} rows`,
      preview: Array.from({ length: rows }, (_, i) => ({
        entity: "transaction" as const,
        entityId: `t${i}`,
        field: "notes",
        before: null,
        after: note,
      })),
    }),
  apply: async (rows, ctx) => {
    applied.push({ rows, sessionId: ctx.sessionId });
    return ok({ changeId: `change-${applied.length}` });
  },
});

export const testUndo = defineWriteTool<{ rows: number }, number>({
  ...testWrite,
  name: "test_undo",
  title: "Test undo",
  description: "An exempt write, like undo_change.",
  input: { rows: { kind: "integer", min: 0, max: 10_000 } },
  limits: "exempt",
  plan: (input, ctx) => testWrite.plan({ ...input, note: "undo" }, ctx),
});

export const TEST_TOOLS = [ping, testWrite, testUndo];
