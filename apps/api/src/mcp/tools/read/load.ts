import {
  type Account,
  accountDisplayName,
  historyStart,
  type IsoDate,
  type Named,
  type Snapshot,
  scopeSnapshot,
} from "@finances/core";
import { scheduledSnapshot } from "../../../db/scheduled-snapshot.ts";
import type { ToolContext } from "../../contract.ts";

export const historyFrom = (ctx: ToolContext): IsoDate => historyStart(ctx.today);

const scoped = async (ctx: ToolContext, snapshot: Promise<Snapshot>): Promise<Snapshot> =>
  scopeSnapshot(await snapshot, ctx.allows);

export const loadSnapshot = (ctx: ToolContext, from?: IsoDate): Promise<Snapshot> => {
  const start = historyFrom(ctx);
  return scoped(ctx, scheduledSnapshot(ctx.ledger, from && from < start ? from : start, ctx.today));
};

export const loadPageSnapshot = (ctx: ToolContext): Promise<Snapshot> => {
  const shown = scheduledSnapshot(ctx.ledger, historyFrom(ctx), ctx.today).then((s) => ({
    ...s,
    accounts: s.accounts.filter((a) => !a.hidden),
  }));
  return scoped(ctx, shown);
};

export const loadReference = (ctx: ToolContext): Promise<Snapshot> =>
  scoped(ctx, ctx.ledger.snapshot(ctx.today, ctx.today));

export const accountNames = (accounts: readonly Account[]): Named[] =>
  accounts.map((a) => ({ id: a.id, name: accountDisplayName(a), also: [a.name] }));

export const openAccounts = (accounts: readonly Account[]): Account[] =>
  accounts.filter((a) => !a.closedOn && !a.hidden);
