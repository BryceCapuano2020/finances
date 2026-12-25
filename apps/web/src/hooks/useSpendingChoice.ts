import type { CompareTo } from "@finances/core";
import { parseCompareTo } from "../lib/compare.ts";
import type { SpendingChart } from "../lib/hero.ts";
import { readLocation, setParams, useParam } from "../router.ts";
import { useAction } from "./useAction.ts";
import { usePreferences } from "./usePreferences.ts";

const ANY = { usual: true, previous: true, lastYear: true };

export const useWantedCompare = (): CompareTo => {
  const { values } = usePreferences();
  return parseCompareTo(useParam("cmp") ?? values.compareTo, ANY);
};

export const useSpendingChoice = (available: Record<CompareTo, boolean>) => {
  const { values, save } = usePreferences();
  const [error, run] = useAction();
  const cmp = useParam("cmp");
  const to = parseCompareTo(cmp ?? values.compareTo, available);
  const wanted = useWantedCompare();

  const setChart = (spendingChart: SpendingChart) => {
    void run(() => save({ spendingChart }));
  };

  const setTo = (compareTo: CompareTo) => {
    const params = readLocation().params;
    if (params.has("cmp")) {
      const merged = new URLSearchParams(params);
      merged.delete("cmp");
      setParams(merged, "replace");
    }
    void run(() => save({ compareTo }));
  };

  return { chart: values.spendingChart, to, wanted, setChart, setTo, error };
};
