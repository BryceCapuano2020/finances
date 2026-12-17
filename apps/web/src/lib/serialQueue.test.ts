import { describe, expect, it } from "vitest";
import { createKeyedQueue, createSerialQueue } from "./serialQueue.ts";

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe("createSerialQueue", () => {
  it("starts each job only after the previous one finished", async () => {
    const run = createSerialQueue();
    const log: string[] = [];
    const slow = run(async () => {
      log.push("slow start");
      await later(30);
      log.push("slow end");
    });
    const fast = run(async () => {
      log.push("fast start");
    });
    await Promise.all([slow, fast]);
    expect(log).toEqual(["slow start", "slow end", "fast start"]);
  });

  it("keeps going after a failure and still reports it to its caller", async () => {
    const run = createSerialQueue();
    const first = run(() => Promise.reject(new Error("boom")));
    const second = run(async () => "ok");
    await expect(first).rejects.toThrow("boom");
    await expect(second).resolves.toBe("ok");
  });
});

describe("createKeyedQueue", () => {
  it("orders jobs with the same key and lets other keys run alongside", async () => {
    const run = createKeyedQueue();
    const log: string[] = [];
    const a1 = run("a", async () => {
      await later(30);
      log.push("a1");
    });
    const a2 = run("a", async () => {
      log.push("a2");
    });
    const b = run("b", async () => {
      log.push("b");
    });
    await Promise.all([a1, a2, b]);
    expect(log).toEqual(["b", "a1", "a2"]);
  });
});
