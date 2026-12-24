import { addDays } from "../dates.ts";
import type { DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";

export interface ReturnFlow extends InvestmentFlow {
  /** Set on money leaving with an emptied account: the part of the whole that left. */
  share?: number;
}

interface Move {
  accountId: string;
  date: IsoDate;
  amountCents: number;
  // Reported flows dated in (after, until] are already in the balances on either side.
  after: IsoDate;
  until: IsoDate;
}

const movesOf = (accountId: string, balances: DatedBalance[]): Move[] => {
  const moves: Move[] = [];
  let funded: DatedBalance | null = null;
  let lastFunded: IsoDate = "";
  for (const row of balances) {
    const held = row.balanceCents > 0;
    if (held && !funded)
      moves.push({
        accountId,
        date: row.date,
        amountCents: row.balanceCents,
        after: lastFunded,
        until: row.date,
      });
    if (row.balanceCents === 0 && funded)
      moves.push({
        accountId,
        date: row.date,
        amountCents: -funded.balanceCents,
        after: funded.date,
        until: "9999-12-31",
      });
    funded = held ? row : null;
    if (held) lastFunded = row.date;
  }
  return moves;
};

// A departure reaches no further than the refill after it.
const bounded = (moves: Move[]): Move[] =>
  moves.map((move, i) =>
    move.amountCents < 0 ? { ...move, until: moves[i + 1]?.until ?? move.until } : move,
  );

// For a return, money first seen in an account inside the range arrives that day, and an emptied
// account's last balance leaves. Neither is a gain or a loss.
export const returnFlows = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): ReturnFlow[] => {
  const known = balances.filter((b) => b.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const moves = [...new Set(known.map((b) => b.accountId))].flatMap((id) =>
    bounded(
      movesOf(
        id,
        known.filter((b) => b.accountId === id),
      ),
    ).filter((m) => m.date > from),
  );
  const reported = flows.filter(
    (f) => !moves.some((m) => m.accountId === f.accountId && f.date > m.after && f.date <= m.until),
  );
  const left = new Map<IsoDate, number>();
  const moved = moves
    .sort((a, b) => a.date.localeCompare(b.date) || a.amountCents - b.amountCents)
    .map(({ accountId, date, amountCents }): ReturnFlow => {
      if (amountCents > 0) return { accountId, date, amountCents };
      const before = carriedTotal(known, addDays(date, -1)) - (left.get(date) ?? 0);
      left.set(date, (left.get(date) ?? 0) - amountCents);
      return { accountId, date, amountCents, share: Math.min(1, -amountCents / before) };
    });
  return [...reported, ...moved].sort((a, b) => a.date.localeCompare(b.date));
};
