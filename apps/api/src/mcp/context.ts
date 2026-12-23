import { type AgentCall, type ChangeActor, todayIso } from "@finances/core";
import { csvExport } from "../data/csv.ts";
import { rowsAfter } from "../data/read.ts";
import { userTables } from "../data/registry.ts";
import { d1Ledger } from "../db/ledger.ts";
import type { AgentLedger, ConnectionInfo, PlaidPort, ToolContext } from "./contract.ts";

const ASSISTANT_TABLES = ["mcp_connections", "mcp_usage"];

const EXPORTED = userTables().flatMap((t) => (ASSISTANT_TABLES.includes(t.name) ? [] : [t.name]));

const agentActor = (connection: ConnectionInfo): ChangeActor => ({
  kind: "agent",
  connectionId: connection.id,
  clientId: connection.clientId,
  name: connection.clientName,
});

const accountFilter = (ids: ConnectionInfo["accountIds"]) =>
  ids === "all" ? () => true : (id: string) => ids.includes(id);

const scopedLedger = (ledger: AgentLedger, ids: ConnectionInfo["accountIds"]): AgentLedger => {
  if (ids === "all") return ledger;
  const allows = accountFilter(ids);
  return {
    ...ledger,
    snapshot: async (from, to) => {
      const s = await ledger.snapshot(from, to);
      return {
        ...s,
        accounts: s.accounts.filter((a) => allows(a.id)),
        recurring: s.recurring.filter((r) => r.accountId !== null && allows(r.accountId)),
      };
    },
    accounts: async () => (await ledger.accounts()).filter((a) => allows(a.id)),
    linkedAccounts: async () => (await ledger.linkedAccounts()).filter((a) => allows(a.id)),
    transactions: async (q) => {
      const asked = [...(q.accountIds ?? []), ...(q.accountId ? [q.accountId] : [])];
      const open = async () =>
        (await ledger.accounts()).filter((a) => !a.closedOn && allows(a.id)).map((a) => a.id);
      const inScope = asked.length ? asked.filter(allows) : q.openOnly ? await open() : ids;
      if (!inScope.length) return [];
      const { accountId: _one, ...rest } = q;
      return ledger.transactions({ ...rest, accountIds: inScope });
    },
    transactionById: async (id) => {
      const t = await ledger.transactionById(id);
      return t && allows(t.accountId) ? t : null;
    },
  };
};

interface ContextInput {
  db: D1Database;
  connection: ConnectionInfo;
  call: AgentCall;
  now: Date;
  timeZone?: string | undefined;
  plaid?: ((ledger: AgentLedger) => PlaidPort) | undefined;
}

export const toolContext = ({
  db,
  connection,
  call,
  now,
  timeZone,
  plaid,
}: ContextInput): ToolContext => {
  const at = now.toISOString();
  const ledger = d1Ledger(
    db,
    () => new Date().toISOString(),
    undefined,
    agentActor(connection),
    call,
    timeZone,
  );
  const scoped = scopedLedger(ledger, connection.accountIds);
  return {
    ledger: scoped,
    ...(plaid && { plaid: plaid(ledger) }),
    data: {
      tables: EXPORTED,
      rows: (table, after) => rowsAfter(db, table, after),
      csv: () => csvExport(db),
    },
    connection,
    now: at,
    today: todayIso(now, timeZone),
    timeZone,
    allows: accountFilter(connection.accountIds),
    claimedChange: () => ledger.callClaimed(),
  };
};
