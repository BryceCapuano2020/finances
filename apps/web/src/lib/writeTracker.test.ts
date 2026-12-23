import { describe, expect, it } from "vitest";
import { createWriteTracker } from "./writeTracker.ts";

describe("createWriteTracker", () => {
  it("asks for no resync when every save works", () => {
    const t = createWriteTracker();
    t.start();
    expect(t.finish()).toBeNull();
  });
  it("asks for a resync at once when the only save fails", () => {
    const t = createWriteTracker();
    const undo = () => {};
    t.start();
    expect(t.finish(undo)).toEqual([undo]);
  });
  it("waits for the slower save before resyncing", () => {
    const t = createWriteTracker();
    const undo = () => {};
    t.start();
    t.start();
    expect(t.finish(undo)).toBeNull();
    expect(t.busy()).toBe(true);
    expect(t.finish()).toEqual([undo]);
    expect(t.busy()).toBe(false);
  });
  it("hands each rollback out once", () => {
    const t = createWriteTracker();
    t.start();
    t.finish(() => {});
    t.start();
    expect(t.finish()).toBeNull();
  });
  it("asks for an owed read once the save made after it settles", () => {
    const t = createWriteTracker();
    t.start();
    t.oweRead();
    expect(t.finish()).toHaveLength(1);
    expect(t.started()).toBe(1);
  });
});
