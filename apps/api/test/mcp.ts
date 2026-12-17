import { toolContext } from "../src/mcp/context.ts";
import type { AgentLedger, ConnectionInfo, PlaidPort, Scope } from "../src/mcp/contract.ts";
import { testD1 } from "./d1.ts";

const testConnection = (over: Partial<ConnectionInfo> = {}): ConnectionInfo => ({
  id: "conn-1",
  clientId: "client-1",
  clientName: "Test agent",
  scopes: ["ledger:read", "ledger:write"],
  accountIds: "all",
  dailyRowCap: 5000,
  ...over,
});

interface TestContextOptions {
  scopes?: Scope[];
  accountIds?: ConnectionInfo["accountIds"];
  db?: D1Database;
  now?: Date;
  sessionId?: string;
  plaid?: (ledger: AgentLedger) => PlaidPort;
}

export const testContext = (options: TestContextOptions = {}) => {
  const db = options.db ?? testD1();
  const connection = testConnection({
    ...(options.scopes && { scopes: options.scopes }),
    ...(options.accountIds && { accountIds: options.accountIds }),
  });
  const now = options.now ?? new Date("2026-03-15T12:00:00Z");
  const sessionId = options.sessionId ?? "session-1";
  const context = (
    summary: string,
    idempotency?: { key: string; hash: string },
    usage?: { bucket: string; rows: number },
  ) =>
    toolContext({
      db,
      connection,
      call: {
        tool: "test_tool",
        summary,
        sessionId,
        ...(idempotency && { idempotency }),
        ...(usage && { usage }),
      },
      now,
      plaid: options.plaid,
    });
  return { db, ctx: context("Test call"), context };
};
