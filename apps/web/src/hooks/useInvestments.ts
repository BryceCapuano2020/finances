import type { InvestmentPerformance } from "@finances/core";
import { useCallback, useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useData } from "../data.tsx";
import { type InvestmentRange, investmentFrom } from "../lib/investments.ts";
import { useBankRows } from "../lib/listEdits.ts";

export const useInvestments = (range: InvestmentRange) => {
  const { demo, today, netWorth, allAccounts } = useData();
  const hiddenKey = allAccounts
    .filter((a) => a.type === "investment" && a.hidden)
    .map((a) => a.id)
    .sort()
    .join(",");
  const historyStart = netWorth[0]?.date;
  const [data, setData] = useState<InvestmentPerformance | null>(null);
  const [error, setError] = useState("");
  const [bankReads, setBankReads] = useState(0);
  useBankRows(useCallback(() => setBankReads((n) => n + 1), []));

  // biome-ignore lint/correctness/useExhaustiveDependencies: a bank read restarts the load
  useEffect(() => {
    let cancelled = false;
    const from = investmentFrom(range, today, historyStart);
    const load = demo
      ? import("../fixtures.ts").then((f) =>
          f.demoInvestments(
            from,
            today,
            new URLSearchParams(window.location.search).get("investments"),
            hiddenKey === "" ? [] : hiddenKey.split(","),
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
  }, [demo, today, range, historyStart, hiddenKey, bankReads]);

  useRouteReady(data !== null || error !== "");
  return { data, error };
};
