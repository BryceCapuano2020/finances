import type { Cents, DatedBalance, IsoDate } from "../domain.ts";

const latestOn = (rows: DatedBalance[], date: IsoDate): Cents | null =>
  rows.findLast((r) => r.date <= date)?.balanceCents ?? null;

export const likeForLikeChange = (
  balances: DatedBalance[],
  from: IsoDate,
  to: IsoDate,
): Cents | null => {
  const sorted = [...balances].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const ids = [...new Set(sorted.map((b) => b.accountId))];
  const changes = ids.flatMap((id) => {
    const rows = sorted.filter((b) => b.accountId === id);
    const start = latestOn(rows, from);
    const end = latestOn(rows, to);
    return start === null || end === null ? [] : [end - start];
  });
  return changes.length === 0 ? null : changes.reduce((sum, c) => sum + c, 0);
};
