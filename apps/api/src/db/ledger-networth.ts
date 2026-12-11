import type { IsoDate, NetWorthPoint } from "@finances/core";

export interface BalanceRow {
  account_id: string;
  date: IsoDate;
  balance_cents: number;
  closed_on: IsoDate | null;
}

export const netWorthSeries = (rows: BalanceRow[], from: IsoDate, to: IsoDate): NetWorthPoint[] => {
  const closedOn = new Map<string, IsoDate>();
  for (const row of rows) if (row.closed_on) closedOn.set(row.account_id, row.closed_on);

  if (!rows.length) return [];
  const dates = [...new Set([from, to, ...rows.map((r) => r.date), ...closedOn.values()])]
    .filter((date) => date >= from && date <= to && date >= (rows[0]?.date ?? from))
    .sort();

  const latest = new Map<string, number>();
  let next = 0;
  return dates.map((date) => {
    for (; next < rows.length && (rows[next]?.date ?? "") <= date; next++) {
      const row = rows[next];
      if (row) latest.set(row.account_id, row.balance_cents);
    }
    let assetsCents = 0;
    let liabilitiesCents = 0;
    for (const [accountId, cents] of latest) {
      const closed = closedOn.get(accountId);
      if (closed && date >= closed) continue;
      if (cents >= 0) assetsCents += cents;
      else liabilitiesCents += cents;
    }
    return { date, assetsCents, liabilitiesCents };
  });
};
