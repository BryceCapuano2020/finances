import type { SourceName, SyncResult } from "@finances/core";
import { type SourceState, sourceState } from "@finances/views/connections/source";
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

export const latestSyncFailed = (status: SyncStatus): boolean => status.plaid?.ok === false;

const ICONS: Record<SourceState["label"], LucideIcon> = {
  None: Minus,
  Imported: Download,
  Failed: CircleX,
  "No accounts": CircleSlash,
  "All closed": Lock,
  Healthy: CircleCheck,
};

export type SourceStatus = SourceState & { icon: LucideIcon };

export const sourceStatus = (...args: Parameters<typeof sourceState>): SourceStatus => {
  const state = sourceState(...args);
  return { ...state, icon: ICONS[state.label] };
};
