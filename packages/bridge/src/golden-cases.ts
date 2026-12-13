import { readFileSync } from "node:fs";
import { DEMO_TODAY, demoSnapshot } from "@finances/core";

export const PINNED_NOW = "2030-12-11T03:00:00Z";

export const inputs: Record<string, () => object> = {
  version: () => ({}),
  today: () => ({ timeZone: "America/Los_Angeles" }),
  demo: () => ({}),
  rooms: () => ({ snapshot: demoSnapshot(), today: DEMO_TODAY }),
  format: () => ({ cents: -123_456, style: "signed" }),
};

export const goldenUrl = (method: string) => new URL(`../golden/${method}.json`, import.meta.url);

export const readGolden = (method: string): { input: object; output: object } =>
  JSON.parse(readFileSync(goldenUrl(method), "utf8"));
