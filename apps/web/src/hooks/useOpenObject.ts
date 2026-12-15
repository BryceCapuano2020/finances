import { type ObjectTarget, objectParams } from "../lib/hashRoute.ts";
import { setParams, useLocation } from "../router.ts";

export const useOpenObject = (): ((target: ObjectTarget) => void) => {
  const { params } = useLocation();
  return (target) => setParams(objectParams(params, target), "push");
};
