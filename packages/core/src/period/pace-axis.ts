import { niceTicks } from "../money.ts";

const HEADROOM = 1.12;
const MIN_TOP_CENTS = 10_000;
const TICK_COUNT = 4;

export interface PaceAxis {
  ticks: number[];
  topCents: number;
}

/**
 * The y axis of the pace chart. It starts at $0, grows to fit the highest line and the Plan, and
 * ends on a tick, so the top tick is never below any value drawn.
 */
export const paceAxis = (values: number[], planCents: number | null): PaceAxis => {
  const peak = Math.max(0, ...values, planCents ?? 0);
  const ticks = niceTicks(Math.max(MIN_TOP_CENTS, peak * HEADROOM), TICK_COUNT);
  return { ticks, topCents: ticks.at(-1) ?? MIN_TOP_CENTS };
};
