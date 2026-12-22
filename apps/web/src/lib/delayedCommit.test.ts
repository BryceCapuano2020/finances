import { describe, expect, it, vi } from "vitest";
import { delayedCommit, flushDelayedCommits, isFlushing } from "./delayedCommit.ts";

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

  it("says it is flushing only while a page-leave commit runs", () => {
    const seen: boolean[] = [];
    delayedCommit(() => seen.push(isFlushing()));
    flushDelayedCommits();
    delayedCommit(() => seen.push(isFlushing())).settle();
    expect(seen).toEqual([true, false]);
    expect(isFlushing()).toBe(false);
  });
});
