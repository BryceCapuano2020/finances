import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";
import {
  type InvestmentPerformance,
  type InvestmentRange,
  investmentFrom,
} from "../lib/investments.ts";

export const useInvestments = (range: InvestmentRange) => {
  const { demo, today, netWorth } = useData();
  const historyStart = netWorth[0]?.date;
  const [data, setData] = useState<InvestmentPerformance | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const from = investmentFrom(range, today, historyStart);
    const load = demo
      ? import("../fixtures.ts").then((f) =>
          f.demoInvestments(
            from,
            today,
            new URLSearchParams(window.location.search).get("investments"),
          ),
        )
      : getJson<InvestmentPerformance>(`/api/investments/performance?from=${from}&to=${today}`);
    load.then(
      (result) => {
        if (cancelled) return;
        setData(result);
        setError("");
      },
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Request failed"),
    );
    return () => {
      cancelled = true;
    };
  }, [demo, today, range, historyStart]);

  return { data, error };
};
