export interface PlanEdit {
  kind: "plan";
  categoryId: string;
  lineCents: number;
  addCents: number;
  clearCents: number;
  floorCents: number;
  bareBelowCents: number;
}

export interface BillEdit {
  kind: "bill";
  entryId: string;
  priceCents: number;
}

export type CellEdit = PlanEdit | BillEdit;

export const storedFor = (edit: CellEdit, typedCents: number): number | null => {
  if (edit.kind === "bill") return typedCents > 0 ? typedCents : null;
  if (typedCents === 0) return edit.clearCents;
  if (typedCents < edit.floorCents) return null;
  return typedCents < edit.bareBelowCents ? typedCents : typedCents + edit.addCents;
};
