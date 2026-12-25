import {
  clampPeriod,
  historyLimits,
  type Period,
  type PeriodLimits,
  parsePeriod,
  periodLimits,
  periodParam,
} from "@finances/core";
import { useMemo } from "react";
import { useData } from "../data.tsx";
import { coreSnapshot } from "../lib/merchant.ts";
import { readLocation, setParams, useParam } from "../router.ts";

export const usePeriodLimits = (loaded = false): PeriodLimits => {
  const { snapshot, today } = useData();
  return useMemo(
    () => (loaded ? periodLimits : historyLimits)(coreSnapshot(snapshot), today),
    [loaded, snapshot, today],
  );
};

export const usePeriod = (loaded = false): [Period, (next: Period) => void] => {
  const { today } = useData();
  const param = useParam("p");
  const limits = usePeriodLimits(loaded);
  // The same object until the period itself changes, so memoized screens can compare it.
  const period = useMemo(
    () => clampPeriod(parsePeriod(param, today), limits),
    [param, today, limits],
  );
  const choose = (next: Period) => {
    const merged = new URLSearchParams(readLocation().params);
    merged.set("p", periodParam(clampPeriod(next, limits)));
    setParams(merged, "push");
  };
  return [period, choose];
};
