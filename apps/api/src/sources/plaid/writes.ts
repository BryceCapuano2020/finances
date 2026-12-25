import type { Account, BankAccount, ChangeActor } from "@finances/core";
import { d1Ledger } from "../../db/ledger.ts";
import type { CommandOutcome } from "../../db/write/run.ts";

export const SYNC_ACTOR: ChangeActor = { kind: "sync", source: "plaid" };

export const syncLedger = (db: D1Database, now: () => string) =>
  d1Ledger(db, now, undefined, SYNC_ACTOR);

export const toBankAccounts = (
  accounts: Account[],
  details: Map<string, Partial<BankAccount>> = new Map(),
): BankAccount[] =>
  accounts.map((a) => ({
    id: a.id,
    external_id: a.externalId,
    name: a.name,
    official_name: a.officialName ?? null,
    institution: a.institution,
    type: a.type,
    subtype: a.subtype,
    mask: a.mask ?? null,
    balance_cents: a.balanceMissing ? null : a.balanceCents,
    ...details.get(a.id),
  }));

export const committed = (command: string, outcome: CommandOutcome) => {
  if (!outcome.ok) throw new Error(`${command} refused: ${outcome.message}`);
  return outcome.plan;
};

export const itemRun = (item: { itemId: string; institutionName: string }, sessionId: string) => ({
  actor: { ...SYNC_ACTOR, name: item.institutionName },
  sessionId,
  connectionId: item.itemId,
});
