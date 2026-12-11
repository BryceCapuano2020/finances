import { expect, it } from "vitest";
import { LLM_MONTHLY_CAP_CENTS, remainingCents } from "./llm-budget.ts";

it("caps the month at $25", () => {
  expect(LLM_MONTHLY_CAP_CENTS).toBe(2500);
});

it("never goes below zero", () => {
  expect(remainingCents(2400)).toBe(100);
  expect(remainingCents(3000)).toBe(0);
});
