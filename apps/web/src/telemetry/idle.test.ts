import { describe, expect, it } from "vitest";
import { createIdle } from "./idle.ts";

describe("createIdle", () => {
  it("resolves at once when nothing is pending", async () => {
    await createIdle().whenIdle();
  });

  it("waits for tracked work, including work tracked while waiting", async () => {
    const idle = createIdle();
    const order: string[] = [];
    let release = () => {};
    idle.track(
      new Promise<void>((resolve) => {
        release = resolve;
      }).then(() => {
        order.push("first");
        idle.track(Promise.resolve().then(() => order.push("second")));
      }),
    );
    const waiting = idle.whenIdle().then(() => order.push("idle"));
    release();
    await waiting;
    expect(order).toEqual(["first", "second", "idle"]);
  });

  it("does not hang on work that fails", async () => {
    const idle = createIdle();
    idle.track(Promise.reject(new Error("boom")));
    await idle.whenIdle();
  });
});
