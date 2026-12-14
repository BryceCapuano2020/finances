import { toolContext } from "../src/mcp/context.ts";
import type { ConnectionInfo, Scope } from "../src/mcp/contract.ts";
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
}

export const testContext = (options: TestContextOptions = {}) => {
  const db = options.db ?? testD1();
  const connection = testConnection({
    ...(options.scopes && { scopes: options.scopes }),
    ...(options.accountIds && { accountIds: options.accountIds }),
  });
  const now = options.now ?? new Date("2026-03-15T12:00:00Z");
  return {
    db,
    ctx: toolContext({ db, connection, sessionId: options.sessionId ?? "session-1", now }),
  };
};
