import type { CompareTo, Snapshot } from "@finances/core";
import { putJson } from "../api.ts";
import { useData } from "../data.tsx";
import { parseCompareTo } from "../lib/compare.ts";
import { DEFAULT_CHART, type SpendingChart } from "../lib/hero.ts";
import { setParams, useLocation } from "../router.ts";

type ViewSettings = NonNullable<Snapshot["viewSettings"]>;

const DEFAULTS: ViewSettings = { spendingChart: DEFAULT_CHART, compareTo: "usual" };

export const useSpendingChoice = (available: Record<CompareTo, boolean>) => {
  const { snapshot, editSnapshot } = useData();
  const { params } = useLocation();
  const saved = snapshot.viewSettings ?? DEFAULTS;
  const to = parseCompareTo(params.get("cmp") ?? saved.compareTo, available);

  const save = (next: ViewSettings) =>
    editSnapshot(
      (s) => ({ ...s, viewSettings: next }),
      () => putJson("/api/view-settings", next),
    );

  const setChart = (spendingChart: SpendingChart) => save({ ...saved, spendingChart });

  const setTo = (compareTo: CompareTo) => {
    if (params.has("cmp")) {
      const merged = new URLSearchParams(params);
      merged.delete("cmp");
      setParams(merged, "replace");
    }
    return save({ ...saved, compareTo });
  };

  return { chart: saved.spendingChart, to, setChart, setTo };
};
