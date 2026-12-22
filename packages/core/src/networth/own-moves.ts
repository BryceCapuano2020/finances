import type {
  Account,
  IsoDate,
  NetWorthPoint,
  OwnTransfer,
  ShownLeg,
  ShownTransfer,
  TransferLeg,
} from "../domain.ts";
import { type Reading, readEarly } from "./read-early.ts";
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
  rows: Reading[],
  date: IsoDate,
  end: IsoDate,
  joins: boolean,
): IsoDate => {
  const i = own.findIndex((r) => r.date >= date);
  const [prior, at, next] = [own[i - 1], own[i], own[i + 1]];
  if (!at) return date;
  const early =
    at.date === date &&
    (next ? readEarly(rows, at, next) : prior !== undefined && readEarly(rows, prior, at));
  if (!early) return i === 0 && joins ? "" : date;
  if (next) return next.date;
  return at.date < end ? date : "";
};

export const ownMoves = <P extends NetWorthPoint>(
  points: P[],
  accounts: Account[],
  transfers: OwnTransfer[],
  carried: (id: string, date: IsoDate) => boolean,
  switched: IsoDate,
): P[] => {
  const last = points.at(-1);
  if (!last) return points;
  const held = readings(points, carried);
  const replaced = takeovers(accounts);
  const rows = new Map<string, Reading[]>();
  for (const { accountId, date, cents } of transfers.flatMap((t) => [t.out, t.into])) {
    const own = rows.get(accountId);
    if (own) own.push({ date, cents });
    else rows.set(accountId, [{ date, cents }]);
  }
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
    const day = shownOn(own, rows.get(leg.accountId) ?? [], leg.date, last.date, since !== "");
    return { accountId: holder, date: leg.date, cents: leg.cents, shown: day, since };
  };
  const moves = transfers.flatMap((t): ShownTransfer[] => {
    if (t.out.date <= switched && t.into.date <= switched) return [];
    const [out, into] = [shown(t.out), shown(t.into)];
    return out && into ? [{ out, into }] : [];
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
