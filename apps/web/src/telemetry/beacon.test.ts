import { afterEach, describe, expect, it, vi } from "vitest";
import { beaconSink } from "./beacon.ts";

const point = {
  kind: "action" as const,
  action: "category.open" as const,
  durationMs: 40,
  inputDelayMs: 4,
  processingMs: 20,
  presentationMs: 16,
  requests: 0,
  serverMs: 0,
  settledMs: 40,
};

afterEach(() => vi.unstubAllGlobals());

describe("beaconSink", () => {
  it("sends the points as a json blob", async () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon });
    beaconSink("/api/metrics")([point]);
    const [url, blob] = sendBeacon.mock.calls[0] as unknown as [string, Blob];
    expect(url).toBe("/api/metrics");
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text())).toEqual([point]);
  });

  it("does nothing when beacons are unavailable or throw", () => {
    vi.stubGlobal("navigator", {});
    expect(() => beaconSink("/api/metrics")([point])).not.toThrow();
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        throw new Error("blocked");
      },
    });
    expect(() => beaconSink("/api/metrics")([point])).not.toThrow();
  });
});
