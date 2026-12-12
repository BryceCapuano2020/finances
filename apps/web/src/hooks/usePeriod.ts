import { type Period, parsePeriod, periodParam } from "@finances/core";
import { useData } from "../data.tsx";
import { setParams, useLocation } from "../router.ts";

export const usePeriod = (): [Period, (next: Period) => void] => {
  const { today } = useData();
  const { params } = useLocation();
  const period = parsePeriod(params.get("p"), today);
  const choose = (next: Period) => {
    const merged = new URLSearchParams(params);
    merged.set("p", periodParam(next));
    setParams(merged, "push");
  };
  return [period, choose];
};
