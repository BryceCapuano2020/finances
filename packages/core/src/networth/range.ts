import { alignEnd } from "../agent/networth.ts";
import type { Cents, IsoDate } from "../domain.ts";
import type { NetWorthSeriesPoint } from "./view.ts";

/**
 * The series for a range. One that reaches today ends on the live figure, as on Wealth. A past
 * range keeps what it ended on, and one with no history stays empty.
 */
export const rangeSeries = (
  points: NetWorthSeriesPoint[],
  to: IsoDate,
  today: IsoDate,
  liveCents: Cents,
): NetWorthSeriesPoint[] => {
  if (to < today) return points;
  return points.length > 0 ? alignEnd(points, liveCents) : [{ date: today, cents: liveCents }];
};
