import type { CompareTo } from "@finances/core";
import { parseCompareTo } from "../lib/compare.ts";
import { setParams, useLocation } from "../router.ts";

export const useCompareTo = (
  available: Record<CompareTo, boolean>,
): [CompareTo, (to: CompareTo) => void] => {
  const { params } = useLocation();
  const to = parseCompareTo(params.get("cmp"), available);
  const choose = (next: CompareTo) => {
    const merged = new URLSearchParams(params);
    merged.set("cmp", next);
    setParams(merged, "replace");
  };
  return [to, choose];
};
