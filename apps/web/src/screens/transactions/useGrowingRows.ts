import { useEffect, useMemo, useState } from "react";
import { type DayGroup, shouldGrow, takeRows } from "../../lib/groupByDay.ts";

const FIRST_ROWS = 30;
const STEP_ROWS = 80;

export const useGrowingRows = (
  groups: DayGroup[],
  resetKey: string,
  loading: boolean,
): DayGroup[] => {
  const [limit, setLimit] = useState(FIRST_ROWS);
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setLimit(FIRST_ROWS);
  }
  const total = useMemo(() => groups.reduce((sum, g) => sum + g.items.length, 0), [groups]);
  useEffect(() => {
    if (!shouldGrow(limit, total, loading)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setLimit((l) => l + STEP_ROWS));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [limit, total, loading]);
  return useMemo(() => takeRows(groups, limit), [groups, limit]);
};
