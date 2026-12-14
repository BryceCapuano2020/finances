import { describe, expect, it } from "vitest";
import {
  type AgentConnection,
  activityHref,
  canWrite,
  capText,
  connectRequestId,
  lastUsedLabel,
  parseCap,
  usedPercent,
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

  it("caps the used bar at full", () => {
    expect(usedPercent(1240, 5000)).toBe(25);
    expect(usedPercent(9000, 5000)).toBe(100);
    expect(usedPercent(0, 0)).toBe(100);
  });

  it("labels last use", () => {
    expect(lastUsedLabel(null, NOW)).toBe("Never");
    expect(lastUsedLabel("2030-12-10T07:58:00Z", NOW)).toBe("2 min ago");
    expect(lastUsedLabel("2030-12-05T07:58:00Z", NOW)).toBe("Dec 5");
  });

  it("parses a typed cap", () => {
    expect(parseCap("5,000")).toBe(5000);
    expect(parseCap("0")).toBe(0);
    expect(parseCap("")).toBeNull();
    expect(parseCap("12a")).toBeNull();
    expect(parseCap("100001")).toBeNull();
    expect(capText(5000)).toBe("5,000");
  });

  it("finds the request id and links to a filtered Activity", () => {
    expect(connectRequestId("/connect/abc-1")).toBe("abc-1");
    expect(connectRequestId("/connect/abc-1/")).toBe("abc-1");
    expect(connectRequestId("/connect")).toBeNull();
    expect(connectRequestId("/")).toBeNull();
    expect(activityHref("c1")).toBe("#/settings/activity?connection=c1");
  });
});
