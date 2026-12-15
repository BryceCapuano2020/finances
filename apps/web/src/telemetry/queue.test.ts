import { describe, expect, it, vi } from "vitest";
import { createBatchQueue } from "./queue.ts";
import { createRingBuffer } from "./ringBuffer.ts";

describe("batch queue", () => {
  it("flushes when the batch reaches its cap", () => {
    const flush = vi.fn();
    const queue = createBatchQueue<number>(3, flush);
    queue.add(1);
    queue.add(2);
    expect(flush).not.toHaveBeenCalled();
    queue.add(3);
    expect(flush).toHaveBeenCalledWith([1, 2, 3]);
  });

  it("flushes the remainder on demand and then stays empty", () => {
    const flush = vi.fn();
    const queue = createBatchQueue<number>(5, flush);
    queue.add(1);
    queue.flush();
    queue.flush();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledWith([1]);
  });

  it("swallows a failing sink and keeps accepting points", () => {
    const flush = vi.fn(() => {
      throw new Error("sink down");
    });
    const queue = createBatchQueue<number>(1, flush);
    expect(() => queue.add(1)).not.toThrow();
    expect(() => queue.add(2)).not.toThrow();
    expect(flush).toHaveBeenCalledTimes(2);
  });
});

describe("ring buffer", () => {
  it("keeps only the newest items in place", () => {
    const ring = createRingBuffer<number>(2);
    const live = ring.items;
    ring.push(1);
    ring.push(2);
    ring.push(3);
    expect(live).toEqual([2, 3]);
  });
});
