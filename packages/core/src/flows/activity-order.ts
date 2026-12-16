export type ActivitySort = "newest" | "oldest" | "biggest" | "smallest";

interface Dated {
  date: string;
  amountCents: number;
}

const newest = (a: Dated, b: Dated) => b.date.localeCompare(a.date);

const SORTS: Record<ActivitySort, (a: Dated, b: Dated) => number> = {
  newest,
  oldest: (a, b) => a.date.localeCompare(b.date),
  biggest: (a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents) || newest(a, b),
  smallest: (a, b) => Math.abs(a.amountCents) - Math.abs(b.amountCents) || newest(a, b),
};

export const activityOrder = <T extends Dated>(rows: readonly T[], sort: ActivitySort): T[] =>
  [...rows].sort(SORTS[sort]);
