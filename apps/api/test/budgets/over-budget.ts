import type { DbBudget } from "./budgets.ts";
import type { Measured } from "./measure.ts";

const LIMITS = [
  ["queries", "maxQueries"],
  ["rowsRead", "maxRowsRead"],
  ["rowsWritten", "maxRowsWritten"],
] as const;

export const overBudget = (measured: Measured, budget: DbBudget) =>
  LIMITS.filter(([used, limit]) => measured[used] > budget[limit]).map(
    ([used, limit]) =>
      `${measured.route} ${used} measured ${measured[used]}, budget ${budget[limit]}`,
  );
