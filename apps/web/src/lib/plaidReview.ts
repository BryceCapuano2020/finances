import { formatNet } from "./format.ts";

export * from "@finances/views/connections/replaces";
export * from "@finances/views/connections/review";
export { sinceDate as rowDate } from "@finances/views/dates";

export const rowAmount = (cents: number): string => formatNet(-cents);
