import type { CategoryKind, SourceName, Variability } from "@finances/core";
import { KIND_LABELS, VARIABILITY_LABELS } from "@finances/views/categories/model";

const LABELS: Record<SourceName, string> = {
  monarch: "Imported",
  plaid: "Plaid",
  detected: "Detected",
  manual: "Manual",
};

export const sourceLabel = (source: SourceName): string => LABELS[source];

export const kindLabel = (kind: CategoryKind): string => KIND_LABELS[kind];

export const variabilityLabel = (variability: Variability | null): string =>
  variability ? VARIABILITY_LABELS[variability] : "";
