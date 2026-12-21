import { describe, expect, it } from "vitest";
import {
  type AgentConnection,
  activityHref,
  canWrite,
  capProblem,
  capText,
  connectedLabel,
  connectRequestId,
  lastUsedLabel,
  parseCap,
} from "./connections.ts";

const NOW = Date.parse("2030-12-10T08:00:00Z");

const connection = (scopes: string[]): AgentConnection => ({
  id: "c1",
  client_id: "k1",
  client_name: "Claude",
  scopes,
  daily_row_cap: 5000,
  rows_today: 0,
  created_at: "2030-12-02T10:00:00Z",
  last_used_at: null,
});

describe("connections", () => {
  it("reads write access from scopes", () => {
    expect(canWrite(connection(["ledger:read", "ledger:write"]))).toBe(true);
    expect(canWrite(connection(["ledger:read"]))).toBe(false);
  });

  it("labels last use", () => {
    expect(lastUsedLabel(null, NOW)).toBe("Never");
    expect(lastUsedLabel("2030-12-10T07:58:00Z", NOW)).toBe("2 min ago");
    expect(lastUsedLabel(new Date(2030, 11, 5, 12).toISOString(), NOW)).toBe("Dec 5");
  });

  it("shows the local calendar day", () => {
    const zone = process.env.TZ;
    process.env.TZ = "Pacific/Honolulu";
    try {
      expect(connectedLabel("2030-12-08T05:00:00.000Z")).toBe("Dec 7");
      expect(lastUsedLabel("2030-12-08T05:00:00.000Z", NOW)).toBe("Dec 7");
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("parses a typed cap", () => {
    expect(parseCap("5,000")).toBe(5000);
    expect(parseCap("0")).toBe(0);
    expect(parseCap("")).toBeNull();
    expect(parseCap("12a")).toBeNull();
    expect(parseCap("100001")).toBeNull();
    expect(capText(5000)).toBe("5,000");
  });

  it("says what is wrong with a typed cap", () => {
    expect(capProblem("")).toBe("Enter a number");
    expect(capProblem("  ")).toBe("Enter a number");
    expect(capProblem("-5")).toBe("0 or more");
    expect(capProblem("2.5")).toBe("Whole number");
    expect(capProblem("many")).toBe("Whole number");
    expect(capProblem("100001")).toBe("Max 100,000");
    expect(capProblem("0")).toBeNull();
    expect(capProblem("5,000")).toBeNull();
  });

  it("finds the request id and links to a filtered Activity", () => {
    expect(connectRequestId("/connect/abc-1")).toBe("abc-1");
    expect(connectRequestId("/connect/abc-1/")).toBe("abc-1");
    expect(connectRequestId("/connect")).toBeNull();
    expect(connectRequestId("/")).toBeNull();
    expect(activityHref("c1")).toBe("#/settings/activity?connection=c1");
  });
});
