import { addMonths, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { NORMAL_MONTHS } from "../period/compare.ts";
import type { Period } from "../period/period.ts";
import { CATEGORY_MONTHS } from "./category-view.ts";
import { olderStart } from "./older-range.ts";

const LONGER_MONTHS = 23;

export const longerStart = (today: IsoDate): IsoDate =>
  `${addMonths(monthOf(today), -LONGER_MONTHS)}-01`;

export const lacksRowsSince = (snapshot: Snapshot, since: IsoDate): boolean =>
  !!olderStart(snapshot) && since < (snapshot.older?.before ?? "");

export const usualLacksRows = (snapshot: Snapshot, { kind, start }: Period): boolean =>
  kind === "month" && lacksRowsSince(snapshot, `${addMonths(monthOf(start), -NORMAL_MONTHS)}-01`);

export const merchantsLackRows = (snapshot: Snapshot, month: IsoMonth): boolean =>
  lacksRowsSince(snapshot, `${addMonths(month, 1 - CATEGORY_MONTHS)}-01`);
