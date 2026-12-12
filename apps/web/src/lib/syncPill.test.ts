import { describe, expect, it } from "vitest";
import { syncPill } from "./syncPill.ts";

const now = Date.parse("2030-12-10T12:00:00Z");

describe("syncPill", () => {
  it("shows short ages and stays calm when fresh", () => {
    expect(syncPill("2030-12-10T11:47:00Z", now)).toEqual({ label: "13m", stale: false });
    expect(syncPill("2030-12-10T11:59:50Z", now)).toEqual({ label: "now", stale: false });
    expect(syncPill("2030-12-10T09:00:00Z", now)).toEqual({ label: "3h", stale: false });
  });
  it("turns amber when stale", () => {
    expect(syncPill("2030-12-09T09:00:00Z", now)).toEqual({ label: "1d", stale: true });
    expect(syncPill(null, now)).toEqual({ label: "never", stale: true });
  });
});
