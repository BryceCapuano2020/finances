import { formatSigned } from "./format.ts";

export * from "@finances/views/cash-flow-chart";

export const signedCents = (cents: number): string => formatSigned(cents);
