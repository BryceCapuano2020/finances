import { DEMO_TODAY } from "@finances/core";
import { type Params, text } from "../context.ts";

export const isDemo = (params: Params): boolean => params.demo === true;

export const nowOf = (params: Params, today: string): number =>
  Date.parse(
    isDemo(params) ? `${DEMO_TODAY}T08:00:00Z` : (text(params, "now") ?? `${today}T08:00:00Z`),
  );

export const parsed = <T>(params: Params, key: string): T | null => {
  const json = text(params, key);
  if (json === null) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};
