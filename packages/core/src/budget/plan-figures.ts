import type { Variability } from "../domain.ts";

const MAX_SPILL = 0.25;

export interface PlanInput {
  plannedCents: number;
  rolloverCents: number;
  spentCents: number;
  variability: Variability;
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

const basisCents = (r: PlanInput): number =>
  r.variability === "non_monthly" ? r.plannedCents : r.plannedCents + r.rolloverCents;

const clamp = (value: number, top: number): number => Math.min(top, Math.max(0, value));

export const planFigure = (r: PlanInput): PlanFigure | null => {
  const planCents = basisCents(r);
  if (r.plannedCents <= 0 || planCents <= 0) return null;
  const gap = planCents - r.spentCents;
  return {
    planCents,
    spentCents: r.spentCents,
    leftCents: Math.max(0, gap),
    overCents: Math.max(0, -gap),
    fill: clamp(r.spentCents / planCents, 1),
    spill: clamp(-gap / planCents, MAX_SPILL),
  };
};

export const planSums = (rows: PlanInput[]): PlanSums => {
  const plannedCents = rows.reduce((sum, r) => sum + (planFigure(r)?.planCents ?? 0), 0);
  const spentCents = rows.reduce((sum, r) => sum + r.spentCents, 0);
  const gap = plannedCents - spentCents;
  return { plannedCents, spentCents, leftCents: Math.max(0, gap), overCents: Math.max(0, -gap) };
};
