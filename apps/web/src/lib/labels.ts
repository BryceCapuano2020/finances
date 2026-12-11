import type { SourceName } from "@finances/core";

const LABELS: Record<SourceName, string> = {
  monarch: "Imported",
  plaid: "Plaid",
  snaptrade: "SnapTrade",
  manual: "Manual",
};

export const sourceLabel = (source: SourceName): string => LABELS[source];
