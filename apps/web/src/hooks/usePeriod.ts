import {
  clampPeriod,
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

export const usePeriodLimits = (): PeriodLimits => {
  const { snapshot, today } = useData();
  return useMemo(() => periodLimits(coreSnapshot(snapshot), today), [snapshot, today]);
};

export const usePeriod = (): [Period, (next: Period) => void] => {
  const { today } = useData();
  const param = useParam("p");
  const limits = usePeriodLimits();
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
