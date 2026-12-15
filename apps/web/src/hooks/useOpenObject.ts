import { type ObjectTarget, objectParams } from "../lib/hashRoute.ts";
import { setParams, useLocation } from "../router.ts";

export const useOpenObject = (): ((target: ObjectTarget, via?: "tx", month?: string) => void) => {
  const { params } = useLocation();
  return (target, via, month) => {
    const next = objectParams(params, target, via);
    if (month) next.set("month", month);
    setParams(next, "push");
  };
};
