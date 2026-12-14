import { useEffect } from "react";
import { setParams, useLocation } from "../router.ts";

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
  useEffect(() => {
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
      const rest = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
      rest.delete("focus");
      setParams(rest, "replace");
    };
    handle = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(handle);
  }, [key]);
};
