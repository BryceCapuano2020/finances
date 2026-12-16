import { type ReactNode, useDeferredValue, useEffect } from "react";

let painted = false;

export const AfterFirstPaint = ({ children }: { children: ReactNode }) => {
  const ready = useDeferredValue(true, painted);
  useEffect(() => {
    if (ready) painted = true;
  }, [ready]);
  return ready ? children : null;
};
