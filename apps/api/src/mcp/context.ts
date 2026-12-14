import { type ChangeActor, todayIso } from "@finances/core";
import { d1Ledger } from "../db/ledger.ts";
import type { AgentLedger, ConnectionInfo, ToolContext } from "./contract.ts";

const agentActor = (connection: ConnectionInfo, sessionId: string): ChangeActor => ({
  kind: "agent",
  connectionId: connection.id,
  clientId: connection.clientId,
  name: connection.clientName,
  sessionId,
});

const accountFilter = (ids: ConnectionInfo["accountIds"]) =>
  ids === "all" ? () => true : (id: string) => ids.includes(id);

const scopedLedger = (ledger: AgentLedger, ids: ConnectionInfo["accountIds"]): AgentLedger => {
  if (ids === "all") return ledger;
  const allows = accountFilter(ids);
  return {
    ...ledger,
    accounts: async () => (await ledger.accounts()).filter((a) => allows(a.id)),
    transactions: async (q) => (await ledger.transactions(q)).filter((t) => allows(t.accountId)),
    transactionById: async (id) => {
      const t = await ledger.transactionById(id);
      return t && allows(t.accountId) ? t : null;
    },
  };
};

interface ContextInput {
  db: D1Database;
  connection: ConnectionInfo;
  sessionId: string;
  now: Date;
  timeZone?: string | undefined;
}

export const toolContext = ({
  db,
  connection,
  sessionId,
  now,
  timeZone,
}: ContextInput): ToolContext => {
  const at = now.toISOString();
  const ledger = d1Ledger(
    db,
    () => new Date().toISOString(),
    undefined,
    agentActor(connection, sessionId),
  );
  return {
    ledger: scopedLedger(ledger, connection.accountIds),
    connection,
    now: at,
    today: todayIso(now, timeZone),
    sessionId,
    allows: accountFilter(connection.accountIds),
  };
};
