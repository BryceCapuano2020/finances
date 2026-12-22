/** Payments are handed out on time first, then date by date in order, then to whatever is nearest. */
export const TURNS = ["on-time", "in-order", "nearest"] as const;

export type Turn = (typeof TURNS)[number];

interface Reach {
  after: number;
  grace: number;
  late: number;
}

export const turnsFor = (
  { after, grace, late }: Reach,
  daysAfter: number,
  owed: boolean,
  bonus: boolean,
): Turn[] => {
  if (bonus) return daysAfter <= after ? ["nearest"] : [];
  if (Math.abs(daysAfter) <= grace) return ["on-time"];
  const inOrder = daysAfter < 0 || (owed && daysAfter <= late);
  const turns: Turn[] = inOrder ? ["in-order"] : [];
  if (daysAfter <= after) turns.push("nearest");
  return turns;
};
