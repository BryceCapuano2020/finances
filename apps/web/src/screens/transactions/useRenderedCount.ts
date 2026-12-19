import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { type Entry, renderedPrefix } from "../../lib/renderedPrefix.ts";

const CHUNK = 100;

export const useRenderedCount = (
  entries: Entry[],
  keepKeys: (string | null)[],
  resetKey: string,
) => {
  const [count, setCount] = useState(CHUNK);
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setCount(CHUNK);
  }
  const keepText = keepKeys.filter((k) => k !== null).join("\n");
  const base = seen === resetKey ? count : CHUNK;
  const length = useMemo(
    () => renderedPrefix(entries, base, keepText === "" ? [] : keepText.split("\n")),
    [entries, base, keepText],
  );
  const rows = useMemo(
    () => entries.slice(0, length).filter((e) => e.row).length,
    [entries, length],
  );
  useEffect(() => {
    if (rows > count) setCount(rows);
  }, [rows, count]);
  const grow = useCallback(
    () => startTransition(() => setCount((c) => Math.max(c, rows) + CHUNK)),
    [rows],
  );
  return { length, rows, grow, all: length >= entries.length };
};
