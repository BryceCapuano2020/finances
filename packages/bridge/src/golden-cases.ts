import { DEMO_TODAY, demoSnapshot, periodOf } from "@finances/core";

export const PINNED_NOW = "2026-12-11T03:00:00Z";

export const inputs: Record<string, () => object> = {
  version: () => ({}),
  today: () => ({ timeZone: "America/Los_Angeles" }),
  demo: () => ({}),
  rooms: () => ({ snapshot: demoSnapshot(), today: DEMO_TODAY }),
  overview: () => ({
    snapshot: demoSnapshot(),
    period: periodOf("month", DEMO_TODAY),
    today: DEMO_TODAY,
  }),
  accountBalance: () => ({ account: demoSnapshot().accounts[0] }),
  format: () => ({ cents: -123_456, style: "signed" }),
};
