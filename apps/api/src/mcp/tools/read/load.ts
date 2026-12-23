import {
  type Account,
  accountDisplayName,
  historyStart,
  type IsoDate,
  type Named,
  pinUnposted,
  type Snapshot,
  scopeSnapshot,
  windowed,
} from "@finances/core";
import { scheduledSnapshot } from "../../../db/scheduled-snapshot.ts";
import type { ToolContext } from "../../contract.ts";

export const historyFrom = (ctx: ToolContext): IsoDate => historyStart(ctx.today);

const scoped = async (ctx: ToolContext, snapshot: Promise<Snapshot>): Promise<Snapshot> =>
  ctx.connection.accountIds === "all"
    ? pinUnposted(await snapshot)
    : scopeSnapshot(await snapshot, ctx.allows);

const asShown = (s: Snapshot): Snapshot => ({
  ...s,
  accounts: s.accounts.filter((a) => !a.hidden),
});

const ALL_HISTORY: IsoDate = "0000-01-01";

export const loadSnapshot = async (ctx: ToolContext, from?: IsoDate): Promise<Snapshot> => {
  const start = from && from < historyFrom(ctx) ? from : historyFrom(ctx);
  const whole = ctx.connection.accountIds === "all";
  const loaded = scheduledSnapshot(ctx.ledger, whole ? start : ALL_HISTORY, ctx.today);
  const shown = await scoped(ctx, loaded.then(asShown));
  return whole ? shown : windowed(shown, start);
};

/** For a question about a period, month or date: the app's window would cut its answer. */
export const loadHistory = (ctx: ToolContext): Promise<Snapshot> => loadSnapshot(ctx, ALL_HISTORY);

export const loadReference = (ctx: ToolContext): Promise<Snapshot> =>
  scoped(ctx, ctx.ledger.snapshot(ctx.today, ctx.today));

export const accountNames = (accounts: readonly Account[]): Named[] =>
  accounts.map((a) => ({ id: a.id, name: accountDisplayName(a), also: [a.name] }));

export const openAccounts = (accounts: readonly Account[]): Account[] =>
  accounts.filter((a) => !a.closedOn && !a.hidden);
