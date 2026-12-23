import { describe, expect, it } from "vitest";
import { loadFlowState, saveFlowState } from "./cashflowState.ts";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

// What a period with nothing saved opens with.
const initialFlowState = loadFlowState("never saved", memory());

describe("cash flow state", () => {
  it("opens closed, unprojected and newest first", () => {
    expect(initialFlowState).toEqual({
      projected: false,
      opened: [],
      all: false,
      compare: false,
      table: false,
      selected: null,
      sort: "newest",
    });
  });
  it("restores what was saved for a period", () => {
    const store = memory();
    const state = { ...initialFlowState, selected: "cat:groceries", opened: ["group:Food"] };
    saveFlowState("month2030-12-01", state, store);
    expect(loadFlowState("month2030-12-01", store)).toEqual(state);
    expect(loadFlowState("month2030-11-01", store)).toEqual(initialFlowState);
  });
  it("ignores a stored plan key", () => {
    const store = { getItem: () => JSON.stringify({ selected: "cat:food", plan: { food: 0 } }) };
    const loaded = loadFlowState("k", store);
    expect(loaded).toEqual({ ...initialFlowState, selected: "cat:food" });
    expect("plan" in loaded).toBe(false);
  });
  it("falls back to the defaults on garbage", () => {
    const store = { getItem: () => "{nope" };
    expect(loadFlowState("x", store)).toEqual(initialFlowState);
  });
  it("keeps Table and Compare when another period opens", () => {
    const store = memory();
    saveFlowState("month2030-12-01", { ...initialFlowState, table: true, compare: true }, store);
    const next = loadFlowState("month2030-11-01", store);
    expect(next.table).toBe(true);
    expect(next.compare).toBe(true);
    expect(next.selected).toBeNull();
  });
  it("lets the latest choice win over what an old period saved", () => {
    const store = memory();
    saveFlowState("a", { ...initialFlowState, table: true }, store);
    saveFlowState("b", { ...initialFlowState, table: false }, store);
    expect(loadFlowState("a", store).table).toBe(false);
  });
});
