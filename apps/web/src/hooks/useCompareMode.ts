import type { CompareMode } from "@finances/core";
import { COMPARE_STORAGE_KEY, parseCompare } from "../lib/compare.ts";
import { setParams, useLocation } from "../router.ts";

const readStored = (): string | null => {
  try {
    return window.localStorage.getItem(COMPARE_STORAGE_KEY);
  } catch {
    return null;
  }
};

export const useCompareMode = (
  available: Partial<Record<CompareMode, boolean>>,
): [CompareMode, (mode: CompareMode) => void] => {
  const { params } = useLocation();
  const mode = parseCompare(params.get("cmp"), readStored(), available);
  const choose = (next: CompareMode) => {
    try {
      window.localStorage.setItem(COMPARE_STORAGE_KEY, next);
    } catch {}
    const merged = new URLSearchParams(params);
    merged.set("cmp", next);
    setParams(merged, "replace");
  };
  return [mode, choose];
};
