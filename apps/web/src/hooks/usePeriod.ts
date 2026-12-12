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
import { setParams, useLocation } from "../router.ts";

export const usePeriodLimits = (): PeriodLimits => {
  const { snapshot, today } = useData();
  return useMemo(() => periodLimits(snapshot, today), [snapshot, today]);
};

export const usePeriod = (): [Period, (next: Period) => void] => {
  const { today } = useData();
  const { params } = useLocation();
  const limits = usePeriodLimits();
  const period = clampPeriod(parsePeriod(params.get("p"), today), limits);
  const choose = (next: Period) => {
    const merged = new URLSearchParams(params);
    merged.set("p", periodParam(clampPeriod(next, limits)));
    setParams(merged, "push");
  };
  return [period, choose];
};
