import { useLayoutEffect } from "react";
import { readLocation, setParams, useLocation } from "../router.ts";

const MAX_FRAMES = 40;

const targetFor = (key: string): HTMLElement | null => {
  const marked = document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(key)}"]`);
  const control = marked?.matches("input, button, a, select, textarea")
    ? marked
    : marked?.querySelector<HTMLElement>("input, button, a, select, textarea");
  if (control) return control;
  return (
    [...document.querySelectorAll<HTMLElement>("main button, main a")].find(
      (el) => el.textContent?.trim().toLowerCase() === key,
    ) ?? null
  );
};

export const useFocusParam = (): void => {
  const { params } = useLocation();
  const key = params.get("focus");
  // A layout effect, so a target that mounted in this commit is focused before
  // the browser paints and before anything can read focus. Later frames only
  // cover targets that mount after data arrives.
  useLayoutEffect(() => {
    if (!key) return;
    let frame = 0;
    let handle = 0;
    const settle = () => {
      const target = targetFor(key);
      if (!target && frame++ < MAX_FRAMES) {
        handle = requestAnimationFrame(settle);
        return;
      }
      (target ?? document.querySelector<HTMLElement>("main h1"))?.focus();
      const rest = new URLSearchParams(readLocation().params);
      rest.delete("focus");
      setParams(rest, "replace");
    };
    settle();
    return () => cancelAnimationFrame(handle);
  }, [key]);
};
