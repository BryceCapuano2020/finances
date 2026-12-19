import type { CategoryUsual } from "./usual.ts";

export const usualTotals = (rows: CategoryUsual[]): { spentCents: number; usualCents: number } => ({
  spentCents: rows.reduce((sum, f) => sum + f.spentCents, 0),
  usualCents: rows.reduce((sum, f) => sum + (f.usualCents ?? 0), 0),
});
