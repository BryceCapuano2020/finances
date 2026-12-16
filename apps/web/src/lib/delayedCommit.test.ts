import { describe, expect, it, vi } from "vitest";
import { delayedCommit, flushDelayedCommits } from "./delayedCommit.ts";

describe("delayedCommit", () => {
  it("commits once however often it settles", () => {
    const commit = vi.fn();
    const pending = delayedCommit(commit);
    pending.settle();
    pending.settle();
    flushDelayedCommits();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("never commits after a cancel", () => {
    const commit = vi.fn();
    delayedCommit(commit).cancel();
    flushDelayedCommits();
    expect(commit).not.toHaveBeenCalled();
  });
});
