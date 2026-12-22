import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";
import { type BillRow, billTotalCents } from "./bills.ts";
import { budgetFor } from "./for-month.ts";

export interface BillClaim {
  scheduledCents: number;
  countedCents: number;
}

export const billClaims = (bills: BillRow[]): Map<string, BillClaim> => {
  const claims = new Map<string, BillClaim>();
  for (const bill of bills) {
    const claim = claims.get(bill.categoryId) ?? { scheduledCents: 0, countedCents: 0 };
    claims.set(bill.categoryId, {
      scheduledCents: claim.scheduledCents + bill.scheduledCents,
      countedCents: claim.countedCents + billTotalCents(bill),
    });
  }
  return claims;
};

export const claimedCents = ({ scheduledCents, countedCents }: BillClaim): number =>
  Math.max(scheduledCents, countedCents);

export const lineRoomCents = (line: BudgetLine, flexible: boolean): number =>
  Math.max(0, line.plannedCents + (flexible ? 0 : line.rolloverCents));

export const flexibleIds = (snapshot: Snapshot): Set<string> =>
  new Set(
    snapshot.categories
      .filter((c) => (c.variability ?? "flexible") === "flexible")
      .map((c) => c.id),
  );

export const linesLessBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  bills: BillRow[],
): Map<string, BudgetLine> => {
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const flexible = flexibleIds(snapshot);
  for (const [categoryId, claim] of billClaims(bills)) {
    const line = lines.get(categoryId);
    if (!line) continue;
    const taken = Math.min(claimedCents(claim), lineRoomCents(line, flexible.has(categoryId)));
    const planned = Math.min(taken, Math.max(0, line.plannedCents));
    lines.set(categoryId, {
      ...line,
      plannedCents: line.plannedCents - planned,
      rolloverCents: line.rolloverCents - (taken - planned),
    });
  }
  return lines;
};
