import type { Snapshot } from "@finances/core";
import { describe, expect, it, vi } from "vitest";
import { type ScheduledReads, scheduledSnapshot } from "./scheduled-snapshot.ts";

const slow = <T>(value: T) => new Promise<T>((done) => setTimeout(() => done(value), 5));
const read = (store: ScheduledReads) => scheduledSnapshot(store, "2030-01-01", "2030-02-01");

describe("scheduledSnapshot", () => {
  it("reads the rows without waiting for the schedule", async () => {
    const started: string[] = [];
    await read({
      scheduleEntries: async () => {
        const entries = await slow([]);
        started.push("schedule done");
        return entries;
      },
      snapshot: async () => {
        started.push("rows started");
        return slow({} as Snapshot);
      },
    });
    expect(started).toEqual(["rows started", "schedule done"]);
  });

  it("fails once when the schedule cannot be read while the rows still load", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const failing = read({
      scheduleEntries: () => Promise.reject(new Error("D1 is busy")),
      snapshot: () => slow({} as Snapshot),
    });
    await expect(failing).rejects.toThrow("D1 is busy");
    await slow(null);
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
