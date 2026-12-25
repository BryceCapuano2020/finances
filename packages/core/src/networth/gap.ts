import { addDays } from "../dates.ts";
import type { Cents, IsoDate } from "../domain.ts";

const MARKET_MOVE = 0.05;
const STALE_MARKET_MOVE = 0.1;
const STALE_DAYS = 7;

export interface Handed {
  before: Cents;
  after: Cents;
}

export const gapCents = (before: Cents, after: Cents): Cents =>
  before !== 0 && (before - after) * Math.sign(before) >= MARKET_MOVE * Math.abs(before)
    ? before - after
    : 0;

const room = (of: Cents, importedOn: IsoDate | undefined, day: IsoDate): Cents => {
  const stale = importedOn !== undefined && importedOn < addDays(day, -STALE_DAYS);
  return Math.abs(of) * (stale ? STALE_MARKET_MOVE : MARKET_MOVE);
};

export const closeAmounts = (
  before: Cents,
  after: Cents,
  importedOn: IsoDate | undefined,
  day: IsoDate,
): boolean => Math.abs(after - before) <= room(before, importedOn, day);

const sum = (cents: Cents[]): Cents => cents.reduce((total, c) => total + c, 0);

const fillGap =
  (left: Cents, room: Cents) =>
  (arrived: Cents): Cents => {
    if (left * arrived <= 0) return 0;
    const filled = Math.abs(arrived) <= Math.abs(left) + room ? arrived : left;
    left = Math.abs(filled) < Math.abs(left) ? left - filled : 0;
    return filled;
  };

export const oldMoney = (
  handed: Handed[],
  joined: Cents[],
  importedOn: IsoDate | undefined,
  day: IsoDate,
): ((arrived: Cents) => Cents) => {
  const short = handed.filter((h) => gapCents(h.before, h.after) !== 0);
  const before = sum(short.map((h) => h.before));
  const gap = sum(short.map((h) => h.before - h.after));
  const slack = room(before, importedOn, day);
  const beside = (cents: Cents) => cents * gap > 0;
  const total = sum([...short.map((h) => h.after), ...joined.filter(beside)]);
  if (gap !== 0 && closeAmounts(before, total, importedOn, day))
    return (arrived) => (beside(arrived) ? arrived : 0);
  return fillGap(gap, slack);
};
