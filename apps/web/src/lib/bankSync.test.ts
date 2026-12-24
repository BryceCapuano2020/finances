import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { takeInRows } from "./syncWaits.ts";

const steps = () => ({
  stillRunning: vi.fn(async () => false),
  takeIn: vi.fn(async () => {}),
  failed: vi.fn(),
});

// A new module each time, so no test sees the last one's phase. syncWaits loads here too,
// because a sync loads it on the way and the fake clock must not run ahead of that.
const freshSync = async () => {
  vi.resetModules();
  await import("./syncWaits.ts");
  return (await import("./bankSync.ts")).bankSync;
};

const done = async () => ({ status: "done" });
const running = async () => ({ status: "running" });

describe("bank sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs once for a double press", async () => {
    const sync = await freshSync();
    const start = vi.fn(done);
    const s = steps();
    await Promise.all([sync.press(start, s), sync.press(start, s)]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(s.takeIn).toHaveBeenCalledTimes(1);
  });

  it("rests for one minute after a finished sync", async () => {
    const sync = await freshSync();
    const start = vi.fn(done);
    await sync.press(start, steps());
    expect(sync.phase()).toBe("resting");
    await sync.press(start, steps());
    await vi.advanceTimersByTimeAsync(59_999);
    expect(sync.phase()).toBe("resting");
    await vi.advanceTimersByTimeAsync(1);
    expect(sync.phase()).toBe("idle");
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("stays running while another sync holds the banks", async () => {
    const sync = await freshSync();
    const s = steps();
    s.stillRunning.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    const pressed = sync.press(running, s);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sync.phase()).toBe("running");
    expect(s.takeIn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    await pressed;
    expect(s.takeIn).toHaveBeenCalledTimes(1);
    expect(sync.phase()).toBe("resting");
  });

  it("follows a sync started elsewhere without starting one", async () => {
    const sync = await freshSync();
    const s = steps();
    const followed = sync.follow(s);
    expect(sync.phase()).toBe("running");
    await vi.advanceTimersByTimeAsync(10_000);
    await followed;
    expect(s.takeIn).toHaveBeenCalledTimes(1);
  });

  it("tells why a request failed and can be pressed again at once", async () => {
    const sync = await freshSync();
    const s = steps();
    const offline = new Error("Offline");
    await sync.press(async () => {
      throw offline;
    }, s);
    expect(s.failed).toHaveBeenCalledWith(offline);
    expect(sync.phase()).toBe("idle");
    expect(s.takeIn).not.toHaveBeenCalled();
  });

  it("keeps resting when the read after a sync fails", async () => {
    const sync = await freshSync();
    const s = steps();
    s.takeIn.mockRejectedValueOnce(new Error("Offline"));
    await sync.press(done, s);
    expect(s.failed).toHaveBeenCalledTimes(1);
    expect(sync.phase()).toBe("resting");
  });

  it("leaves the other sync time to finish its sorting before reading", async () => {
    const sync = await freshSync();
    const s = steps();
    void sync.follow(s);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.takeIn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(s.takeIn).toHaveBeenCalledTimes(1);
  });

  it("tries a failed status check again", async () => {
    const sync = await freshSync();
    const s = steps();
    s.stillRunning.mockRejectedValueOnce(new Error("Offline"));
    void sync.follow(s);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(s.failed).not.toHaveBeenCalled();
    expect(s.takeIn).toHaveBeenCalledTimes(1);
  });

  it("gives up after three failed status checks in a row", async () => {
    const sync = await freshSync();
    const s = steps();
    s.stillRunning.mockRejectedValue(new Error("Offline"));
    void sync.follow(s);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(s.failed).toHaveBeenCalledTimes(1);
    expect(sync.phase()).toBe("idle");
  });

  it("turns for a sync that starts during the rest, and rests from its end", async () => {
    const sync = await freshSync();
    await sync.press(done, steps());
    await vi.advanceTimersByTimeAsync(55_000);
    void sync.follow(steps());
    expect(sync.phase()).toBe("running");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync.phase()).toBe("resting");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(sync.phase()).toBe("resting");
  });

  it("tells listeners about each change until they leave", async () => {
    const sync = await freshSync();
    const seen: string[] = [];
    const leave = sync.subscribe(() => seen.push(sync.phase()));
    await sync.press(done, steps());
    leave();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual(["running", "resting"]);
  });
});

describe("takeInRows", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      activeElement: null,
      body: {},
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal(
      "MutationObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads again when a newer read took its place", async () => {
    const due = { current: false };
    let reads = 0;
    const read = async () => {
      reads += 1;
      if (reads === 2) due.current = false;
      return null;
    };
    await takeInRows(read, due);
    expect(reads).toBe(2);
  });

  it("passes on why the read failed", async () => {
    const boom = new Error("boom");
    const read = () => Promise.reject(boom);
    await expect(takeInRows(read, { current: false })).rejects.toBe(boom);
  });
});
