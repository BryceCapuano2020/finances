import type { SyncResult } from "@finances/core";

export interface SourceState {
  label: "None" | "Imported" | "Failed" | "No accounts" | "All closed" | "Healthy";
  tone: "pos" | "neg" | "neutral";
}

export const sourceState = (
  name: string,
  sync: SyncResult | null | undefined,
  total: number,
  closedOnly: boolean,
): SourceState => {
  if (name === "monarch" || !sync)
    return { label: total === 0 ? "None" : "Imported", tone: "neutral" };
  if (!sync.ok) return { label: "Failed", tone: "neg" };
  if (total === 0) return { label: "No accounts", tone: "neutral" };
  if (closedOnly) return { label: "All closed", tone: "neutral" };
  return { label: "Healthy", tone: "pos" };
};
