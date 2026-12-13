import { describe, expect, it } from "vitest";
import { initialFlowState, loadFlowState, saveFlowState } from "./cashflowState.ts";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe("cash flow state", () => {
  it("restores what was saved for a period", () => {
    const store = memory();
    const state = { ...initialFlowState, selected: "cat:groceries", opened: ["group:Food"] };
    saveFlowState("month2030-12-01", state, store);
    expect(loadFlowState("month2030-12-01", store)).toEqual(state);
    expect(loadFlowState("month2030-11-01", store)).toEqual(initialFlowState);
  });
  it("never restores a what-if plan", () => {
    const store = memory();
    saveFlowState("k", { ...initialFlowState, plan: { food: 0 } }, store);
    expect(loadFlowState("k", store).plan).toEqual({});
  });
  it("falls back to the defaults on garbage", () => {
    const store = { getItem: () => "{nope" };
    expect(loadFlowState("x", store)).toEqual(initialFlowState);
  });
});
