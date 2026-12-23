import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Interaction } from "./interactions.ts";
import { observeInteractions } from "./observe.ts";

class FakeElement {
  constructor(private action: string) {}
  closest() {
    return { getAttribute: () => this.action };
  }
}

let deliver: (batch: unknown[]) => void = () => undefined;

class FakeObserver {
  static supportedEntryTypes = ["event"];
  constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
    deliver = (batch) => callback({ getEntries: () => batch });
  }
  observe() {}
  takeRecords() {
    return [];
  }
}

// Watches a fake browser and returns a function that reports one batch of its entries.
const watch = (onInteractions: (found: Interaction[]) => void) => {
  observeInteractions(onInteractions, { actionAt: () => null } as never);
  return deliver;
};

const target = (action: string) => new FakeElement(action);

const entry = (over: Record<string, unknown> = {}) => ({
  interactionId: 7,
  startTime: 100,
  duration: 32,
  processingStart: 101,
  processingEnd: 102,
  target: target("transactions.mark-reviewed"),
  ...over,
});

describe("observeInteractions", () => {
  beforeAll(() => {
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("PerformanceObserver", FakeObserver);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("reports a tap once and completes it when the click arrives in a later batch", () => {
    const reported: Interaction[] = [];
    const add = watch((found) => reported.push(...found));
    add([entry()]);
    add([entry({ startTime: 120, duration: 300 })]);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({ startTime: 120, endTime: 420, eventTimes: [100, 120] });
  });

  it("does not emit a second point for a late entry of a reported interaction", () => {
    const calls: number[] = [];
    const add = watch((found) => calls.push(found.length));
    add([entry()]);
    add([entry({ startTime: 120 })]);
    add([entry({ startTime: 140 })]);
    expect(calls).toEqual([1]);
  });

  it("reports separate interactions separately", () => {
    const reported: Interaction[] = [];
    const add = watch((found) => reported.push(...found));
    add([entry({ interactionId: 1 })]);
    add([entry({ interactionId: 2 })]);
    expect(reported).toHaveLength(2);
  });

  it("ignores entries without an interaction id or a name", () => {
    const reported: Interaction[] = [];
    const add = watch((found) => reported.push(...found));
    add([entry({ interactionId: 0 }), entry({ interactionId: 3, target: null })]);
    expect(reported).toEqual([]);
  });
});
