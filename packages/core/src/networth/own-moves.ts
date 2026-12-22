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
  const listed = copies.every(
    (a) => !isImportedTotalId(a.id) && (replaced.has(a.id) || !recorded.has(a.id)),
  );
  const chainOf = (leg: TransferLeg) => withTakenOver(leg.accountId, replaced);
  const balanceRows = (id: string): Reading[] =>
    (recorded.get(id) ?? []).map((b) => ({ date: b.date, cents: b.balanceCents }));
  const countedRows = new Map(
    copies.map((a) => [a.id, balanceRows(a.id).filter((r) => !a.closedOn || r.date < a.closedOn)]),
  );
  const inHistory = (leg: TransferLeg): boolean =>
    chainOf(leg).some((id) => {
      const own = countedRows.get(id) ?? [];
      const i = own.findIndex((r) => r.date >= leg.date);
      const [prior, at] = [own[i - 1], own[i]];
      if (!prior || !at) return false;
      const last = i === own.length - 1 && at.date === leg.date;
      return !(last && readEarly(rowsOf(leg.accountId), prior, at, undefined));
    });
  /** True when none of these accounts had a balance from before the money moved. */
  const startsAfter = (leg: TransferLeg, ids: string[]): boolean => {
    const [first, next] = ids.flatMap(balanceRows).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!first || first.date > leg.date) return true;
    return first.date === leg.date && !readEarly(rowsOf(leg.accountId), undefined, first, next);
  };
  // Copies with linked successors and no plain handover: the jump to the linked balance on the
  // switch day is left out of the change, and with it any money it already holds.
  const absorbs = copies.every(
    (a) =>
      !isImportedTotalId(a.id) &&
      (a.closedOn !== switched || replaced.has(a.id) || !recorded.has(a.id)),
  );
  /** Whether the change holds this leg's money moving. Null when the data cannot tell. */
  const visible = (leg: TransferLeg, underWay: boolean): boolean | null => {
    if (leg.date > switched) return true;
    const chain = chainOf(leg);
    const linked = chain.filter((id) => !countedRows.has(id));
    if (linked.length < chain.length)
      return !absorbs || inHistory(leg) || !startsAfter(leg, linked);
    if (!startsAfter(leg, chain)) return true;
    const joinedLater = (recorded.get(leg.accountId)?.[0]?.date ?? "") > switched;
    if (listed || (underWay && joinedLater)) return false;
    return null;
  };
  const unlisted = (leg: ShownLeg): ShownLeg => ({
    ...leg,
    shown: "",
    since: leg.since > switched ? leg.since : switched,
  });
  const moves = transfers.flatMap((t): ShownTransfer[] => {
    const settled = t.out.date <= switched && t.into.date <= switched;
    const [left, arrived] = [visible(t.out, !settled), visible(t.into, !settled)];
    // Money that left and arrived by the switch day matters only when one end alone shows it.
    if (settled && (!absorbs || left === null || arrived === null || left === arrived)) return [];
    const [out, into] = [shown(t.out), shown(t.into)];
    if (!out || !into) return [];
    return [
      {
        out: left === false ? unlisted(out) : out,
        into: arrived === false ? unlisted(into) : into,
      },
    ];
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
