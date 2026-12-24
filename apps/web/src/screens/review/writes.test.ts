import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isBackground } from "../../telemetry/background.ts";
import { writeTransaction } from "./writes.ts";

const seen: { url: string; background: boolean }[] = [];
const releases: Array<() => void> = [];

const flush = () => new Promise<void>((r) => setTimeout(r));
const finishNext = async () => {
  await flush();
  releases.shift()?.();
};

describe("writeTransaction", () => {
  beforeEach(() => {
    seen.length = 0;
    releases.length = 0;
    vi.stubGlobal(
      "fetch",
      (url: string, init: RequestInit) =>
        new Promise<Response>((resolve) => {
          // Test files share one page (--isolate=false), so another file's late read can arrive
          // here. It is not a write under test.
          if (init.method === "GET") return;
          seen.push({ url, background: isBackground() });
          releases.push(() =>
            resolve(new Response("{}", { headers: { "content-type": "application/json" } })),
          );
        }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("marks a background write even when it waits in the queue", async () => {
    const first = writeTransaction("t1", { reviewed: true }, true);
    const second = writeTransaction("t1", { reviewed: false }, true);
    await finishNext();
    await first;
    await finishNext();
    await second;
    expect(seen.map((s) => s.background)).toEqual([true, true]);
  });

  it("leaves a write the screen waits for as a counted request", async () => {
    const write = writeTransaction("t2", { reviewed: false });
    await finishNext();
    await write;
    expect(seen).toEqual([{ url: "/api/transactions/t2", background: false }]);
  });
});
