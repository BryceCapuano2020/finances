import type { CompareTo } from "@finances/core";
import { parseCompareTo } from "../lib/compare.ts";
import type { SpendingChart } from "../lib/hero.ts";
import { setParams, useLocation } from "../router.ts";
import { usePreferences } from "./usePreferences.ts";

export const useSpendingChoice = (available: Record<CompareTo, boolean>) => {
  const { values, save } = usePreferences();
  const { params } = useLocation();
  const to = parseCompareTo(params.get("cmp") ?? values.compareTo, available);

  const setChart = (spendingChart: SpendingChart) => save({ spendingChart });

  const setTo = (compareTo: CompareTo) => {
    if (params.has("cmp")) {
      const merged = new URLSearchParams(params);
      merged.delete("cmp");
      setParams(merged, "replace");
    }
    return save({ compareTo });
  };

  return { chart: values.spendingChart, to, setChart, setTo };
};
