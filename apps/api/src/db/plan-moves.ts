import {
  addDays,
  type BillAmount,
  billPlanMoves,
  type IsoDate,
  type IsoMonth,
} from "@finances/core";
import { type ScheduledReads, scheduledSnapshot } from "./scheduled-snapshot.ts";

const HISTORY_DAYS = 730;

export const planMoves = async (
  store: ScheduledReads,
  amounts: BillAmount[],
  month: IsoMonth,
  today: IsoDate,
) => {
  if (amounts.length === 0) return [];
  const snapshot = await scheduledSnapshot(store, addDays(today, -HISTORY_DAYS), today);
  return billPlanMoves(snapshot, amounts, month, today);
};
