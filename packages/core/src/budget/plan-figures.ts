const MAX_SPILL = 0.25;

export interface PlanInput {
  plannedCents: number;
  spentCents: number;
}

export interface PlanFigure {
  planCents: number;
  spentCents: number;
  leftCents: number;
  overCents: number;
  fill: number;
  spill: number;
}

export interface PlanSums {
  plannedCents: number;
  spentCents: number;
  leftCents: number;
  overCents: number;
}

export interface BillInput {
  plannedCents: number;
  spentCents: number;
  unpaidCents: number;
}

const clamp = (value: number, top: number): number => Math.min(top, Math.max(0, value));

export const planFigure = ({ plannedCents, spentCents }: PlanInput): PlanFigure | null => {
  if (plannedCents <= 0) return null;
  const gap = plannedCents - spentCents;
  return {
    planCents: plannedCents,
    spentCents,
    leftCents: Math.max(0, gap),
    overCents: Math.max(0, -gap),
    fill: clamp(spentCents / plannedCents, 1),
    spill: clamp(-gap / plannedCents, MAX_SPILL),
  };
};

const sumsOf = (plannedCents: number, spentCents: number): PlanSums => {
  const gap = plannedCents - spentCents;
  return { plannedCents, spentCents, leftCents: Math.max(0, gap), overCents: Math.max(0, -gap) };
};

export const planSums = (rows: PlanInput[]): PlanSums =>
  sumsOf(
    rows.reduce((sum, r) => sum + (planFigure(r)?.planCents ?? 0), 0),
    rows.reduce((sum, r) => sum + r.spentCents, 0),
  );

export const sectionSums = (sections: PlanInput[]): PlanSums =>
  sumsOf(
    sections.reduce((sum, s) => sum + s.plannedCents, 0),
    sections.reduce((sum, s) => sum + s.spentCents, 0),
  );

export const billShownCents = (bill: BillInput): number =>
  bill.unpaidCents === 0 && bill.spentCents > 0 ? bill.spentCents : bill.plannedCents;
