import { type ObjectTarget, objectParams } from "../lib/hashRoute.ts";
import { setParams, useLocation } from "../router.ts";

export const useOpenObject = (): ((target: ObjectTarget, via?: "tx") => void) => {
  const { params } = useLocation();
  return (target, via) => setParams(objectParams(params, target, via), "push");
};
