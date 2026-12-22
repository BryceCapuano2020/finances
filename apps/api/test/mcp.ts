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
  connectionId?: string;
  dailyRowCap?: number;
  plaid?: (ledger: AgentLedger) => PlaidPort;
  tool?: string;
}

export const testContext = (options: TestContextOptions = {}) => {
  const db = options.db ?? testD1();
  const connection = testConnection({
    ...(options.scopes && { scopes: options.scopes }),
    ...(options.accountIds && { accountIds: options.accountIds }),
    ...(options.connectionId && { id: options.connectionId }),
    ...(options.dailyRowCap !== undefined && { dailyRowCap: options.dailyRowCap }),
  });
  const now = options.now ?? new Date("2026-03-15T12:00:00Z");
  const sessionId = options.sessionId ?? "session-1";
  const context = (
    summary: string,
    idempotency?: { key: string; hash: string },
    usage?: { bucket: string; rows: number },
    runSessionId?: string,
  ) =>
    toolContext({
      db,
      connection,
      call: {
        tool: options.tool ?? "test_tool",
        summary,
        sessionId,
        ...(idempotency && { idempotency }),
        ...(usage && { usage }),
        ...(runSessionId && { runSessionId }),
      },
      now,
      plaid: options.plaid,
    });
  return { db, ctx: context("Test call"), context };
};
