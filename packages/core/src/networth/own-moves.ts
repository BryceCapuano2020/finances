import { isImportedTotalId } from "../accounts/imported.ts";
import type {
  Account,
  DatedBalance,
  IsoDate,
  NetWorthPoint,
  OwnTransfer,
  ShownLeg,
  ShownTransfer,
  Transaction,
  TransferLeg,
} from "../domain.ts";
import { type Reading, type Rows, readEarly, rowsByAccount } from "./read-early.ts";
import { takeovers, withTakenOver } from "./replaced.ts";

type Readings = Map<string, Reading[]>;

const readings = (
  points: NetWorthPoint[],
  carried: (id: string, date: IsoDate) => boolean,
): Readings => {
  const result: Readings = new Map();
  for (const { date, accountCents } of points)
    for (const [id, cents] of Object.entries(accountCents ?? {})) {
      if (carried(id, date)) continue;
      const own = result.get(id);
      if (own) own.push({ date, cents });
      else result.set(id, [{ date, cents }]);
    }
  return result;
};

const shownOn = (
  own: Reading[],
  rows: Rows,
  date: IsoDate,
  end: IsoDate,
  joins: boolean,
): IsoDate => {
  const i = own.findIndex((r) => r.date >= date);
  const [prior, at, next] = [own[i - 1], own[i], own[i + 1]];
  if (!at) return date;
  const early = at.date === date && readEarly(rows, prior, at, next);
  if (!early) return i === 0 && joins ? "" : date;
  if (next) return next.date;
  return at.date < end ? date : "";
};

export const ownMoves = <P extends NetWorthPoint>(
  points: P[],
  accounts: Account[],
  transfers: OwnTransfer[],
  transactions: Transaction[],
  recorded: ReadonlyMap<string, DatedBalance[]>,
  carried: (id: string, date: IsoDate) => boolean,
  switched: IsoDate,
): P[] => {
  const last = points.at(-1);
  if (!last) return points;
  const held = readings(points, carried);
  const replaced = takeovers(accounts);
  const rowsOf = rowsByAccount(transactions, transfers);
  const imported = new Set(accounts.filter((a) => a.source === "monarch").map((a) => a.closedOn));
  const joinsOn = (chain: string[]): IsoDate => {
    const [first = ""] = chain.map((id) => held.get(id)?.[0]?.date ?? "").sort();
    return first === points[0]?.date || imported.has(first) ? "" : first;
  };
  const shown = (leg: TransferLeg): ShownLeg | null => {
    const chain = withTakenOver(leg.accountId, replaced).filter((id) => held.has(id));
    const holder =
      chain.findLast((id) => (held.get(id)?.at(-1)?.date ?? "") >= leg.date) ?? chain[0];
    if (holder === undefined) return null;
    const own = held.get(holder) ?? [];
    const since = joinsOn(chain);
    const day = shownOn(own, rowsOf(leg.accountId), leg.date, last.date, since !== "");
    return { accountId: holder, date: leg.date, cents: leg.cents, shown: day, since };
  };
  const copies = accounts.filter((a) => a.source === "monarch");
  // Only imported copies that all match a linked account show which accounts the history held.
  const listed = copies.every(
    (a) => !isImportedTotalId(a.id) && (a.closedOn !== switched || replaced.has(a.id)),
  );
  const copyIds = new Set(copies.map((a) => a.id));
  const chainOf = (leg: TransferLeg) => withTakenOver(leg.accountId, replaced);
  const balanceRows = (id: string): Reading[] =>
    (recorded.get(id) ?? []).map((b) => ({ date: b.date, cents: b.balanceCents }));
  // The copy's own balances moved with the leg. Else the handover already leaves it out.
  const inHistory = (leg: TransferLeg): boolean =>
    chainOf(leg).some((id) => {
      const own = copyIds.has(id) ? balanceRows(id) : [];
      const i = own.findIndex((r) => r.date >= leg.date);
      const [prior, at] = [own[i - 1], own[i]];
      if (!prior || !at) return false;
      const last = i === own.length - 1 && at.date === leg.date;
      return !(last && readEarly(rowsOf(leg.accountId), prior, at, undefined));
    });
  // No copy, and no balance that already saw the leg.
  const unseen = (leg: TransferLeg): boolean => {
    const chain = chainOf(leg);
    if (chain.some((id) => copyIds.has(id))) return false;
    const [first, next] = chain.flatMap(balanceRows).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!first || first.date > leg.date) return true;
    return first.date === leg.date && !readEarly(rowsOf(leg.accountId), undefined, first, next);
  };
  const unlisted = (leg: ShownLeg): ShownLeg => ({ ...leg, shown: "", since: switched });
  const moves = transfers.flatMap((t): ShownTransfer[] => {
    const settled = t.out.date <= switched && t.into.date <= switched;
    const toNew = listed && inHistory(t.out) && unseen(t.into);
    const fromNew = listed && inHistory(t.into) && unseen(t.out);
    if (settled && !toNew && !fromNew) return [];
    const [out, into] = [shown(t.out), shown(t.into)];
    if (!out || !into) return [];
    if (!settled) return [{ out, into }];
    return [toNew ? { out, into: unlisted(into) } : { out: unlisted(out), into }];
  });
  const removed = accounts
    .filter((a) => a.disconnected && !replaced.has(a.id))
    .flatMap((a) => withTakenOver(a.id, replaced));
  return [
    ...points.slice(0, -1),
    {
      ...last,
      ...(moves.length ? { transfers: moves } : {}),
      ...(removed.length ? { removed } : {}),
    },
  ];
};

export const onePairPerRow = <T extends { outId: string; inId: string }>(pairs: T[]): T[] => {
  const taken = new Set<string>();
  return pairs.filter(({ outId, inId }) => {
    if (taken.has(outId) || taken.has(inId)) return false;
    taken.add(outId).add(inId);
    return true;
  });
};
