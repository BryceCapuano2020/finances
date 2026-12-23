import { overLabel as label } from "@finances/views/budget-rows-text";
import { exactCents, formatDollars } from "./format.ts";

export { UNCATEGORIZED_ROW } from "@finances/core";
export {
  daysLeft,
  type PlanComparison,
  type PlanRow,
  unusedYearly,
} from "@finances/views/budget-rows-text";

export const overLabel = (overCents: number): string =>
  label({ formatDollars }, exactCents, overCents);
