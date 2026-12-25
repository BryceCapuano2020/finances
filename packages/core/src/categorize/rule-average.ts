import { monthOf } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import type { RuleActivity } from "./rule-activity.ts";

export const ruleAverageMonth = (
  { rows, average }: RuleActivity,
  today: IsoDate,
): number | null => {
  const first = rows.at(-1)?.date;
  return first && monthOf(first) < monthOf(today) ? average : null;
};
