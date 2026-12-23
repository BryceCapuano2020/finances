import type { DayGroup as Group } from "@finances/views/group-by-day";
import type { Transaction } from "./merchant.ts";

export { groupByDay, otherInRange, splitOther } from "@finances/views/group-by-day";
export type DayGroup = Group<Transaction>;
