import { useEffect, useRef, useState } from "react";
import { buildHash, parseHash, redirectFor } from "./lib/hashRoute.ts";

export interface Location {
  path: string;
  params: URLSearchParams;
}

const read = (): Location => {
  if (typeof window === "undefined") return { path: "/", params: new URLSearchParams() };
  const here = parseHash(window.location.hash);
  const target = redirectFor(here.path);
  if (target) {
    window.history.replaceState(null, "", buildHash(target, new URLSearchParams()));
    return parseHash(window.location.hash);
  }
  return here;
};

const PARAMS_EVENT = "paramschange";

const announce = () => window.dispatchEvent(new Event(PARAMS_EVENT));

export const setParams = (params: URLSearchParams, mode: "push" | "replace"): void => {
  const url = buildHash(read().path, params);
  if (url === window.location.hash) return;
  if (mode === "replace") window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  announce();
};

export const useLocation = (): Location => {
  const [location, setLocation] = useState(read);
  useEffect(() => {
    const update = () => setLocation(read());
    window.addEventListener("hashchange", update);
    window.addEventListener(PARAMS_EVENT, update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener(PARAMS_EVENT, update);
    };
  }, []);
  return location;
};

export const useRoute = (): string => useLocation().path;

const SAVED_KEY = "idx";

export const useRouteEffects = (title: string): void => {
  const positions = useRef(new Map<number, number>());
  const counter = useRef(0);
  const current = useRef(0);

  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const stamp = (): number => {
      const state = window.history.state as Record<string, number> | null;
      if (state && typeof state[SAVED_KEY] === "number") return state[SAVED_KEY];
      counter.current += 1;
      window.history.replaceState({ [SAVED_KEY]: counter.current }, "");
      return counter.current;
    };
    current.current = stamp();
    const onChange = () => {
      positions.current.set(current.current, window.scrollY);
      const state = window.history.state as Record<string, number> | null;
      const known = state && typeof state[SAVED_KEY] === "number";
      current.current = stamp();
      window.scrollTo(0, known ? (positions.current.get(current.current) ?? 0) : 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const first = useRef(true);
  useEffect(() => {
    document.title = title;
    if (!first.current)
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    first.current = false;
  }, [title]);
};
