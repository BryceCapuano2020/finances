import type { Cents } from "../domain.ts";

export type PlanChange = "none" | "cleared" | "saved";

export const planChange = (currentCents: Cents, enteredCents: Cents): PlanChange =>
  enteredCents === currentCents ? "none" : enteredCents === 0 ? "cleared" : "saved";
