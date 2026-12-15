import type { DatedBalance } from "@finances/core";
import { addDays } from "@finances/core";
import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";

const SPARK_DAYS = 90;

export const useAccountHistory = (days = SPARK_DAYS): DatedBalance[] => {
  const { demo, today } = useData();
  const [rows, setRows] = useState<DatedBalance[]>([]);
  const from = addDays(today, -days);

  useEffect(() => {
    let cancelled = false;
    const load = demo
      ? import("../fixtures.ts").then((f) => f.demoAccountHistory(from, today))
      : getJson<DatedBalance[]>(`/api/account-history?from=${from}&to=${today}`);
    load.then(
      (result) => !cancelled && setRows(result),
      () => !cancelled && setRows([]),
    );
    return () => {
      cancelled = true;
    };
  }, [demo, from, today]);

  return rows;
};
