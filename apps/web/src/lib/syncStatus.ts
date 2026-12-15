import type { SourceName, SyncResult } from "@finances/core";
import {
  CircleCheck,
  CircleSlash,
  CircleX,
  Download,
  Lock,
  type LucideIcon,
  Minus,
} from "lucide-react";

export type SyncStatus = Partial<
  Record<Extract<SourceName, "plaid" | "monarch">, SyncResult | null>
>;

export const latestSyncAt = (status: SyncStatus): string | null =>
  status.plaid?.ok ? status.plaid.finishedAt : null;

export const latestSyncFailed = (status: SyncStatus): boolean => status.plaid?.ok === false;

export interface SourceStatus {
  label: string;
  icon: LucideIcon;
  tone: "pos" | "neg" | "neutral";
}

export const sourceStatus = (
  name: string,
  sync: SyncResult | null | undefined,
  total: number,
  closedOnly: boolean,
): SourceStatus => {
  if (name === "monarch" || !sync)
    return total === 0
      ? { label: "None", icon: Minus, tone: "neutral" }
      : { label: "Imported", icon: Download, tone: "neutral" };
  if (!sync.ok) return { label: "Failed", icon: CircleX, tone: "neg" };
  if (total === 0) return { label: "No accounts", icon: CircleSlash, tone: "neutral" };
  if (closedOnly) return { label: "All closed", icon: Lock, tone: "neutral" };
  return { label: "Healthy", icon: CircleCheck, tone: "pos" };
};
