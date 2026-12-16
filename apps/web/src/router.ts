import { useEffect, useRef, useSyncExternalStore } from "react";
import { buildHash, parseHash, redirectFor, redirectHash } from "./lib/hashRoute.ts";

export interface Location {
  path: string;
  params: URLSearchParams;
}

export const readLocation = (): Location => {
  if (typeof window === "undefined") return { path: "/spending", params: new URLSearchParams() };
  const here = parseHash(window.location.hash);
  const target = redirectFor(here.path, here.params);
  if (target) {
    window.history.replaceState(null, "", redirectHash(target, here.params));
    return parseHash(window.location.hash);
  }
  return here;
};

export const PARAMS_EVENT = "paramschange";

const announce = () => window.dispatchEvent(new Event(PARAMS_EVENT));

export const setParams = (params: URLSearchParams, mode: "push" | "replace"): void => {
  const url = buildHash(readLocation().path, params);
  if (url === window.location.hash) return;
  if (mode === "replace") window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  announce();
};

export const navigate = (hash: string): void => {
  window.history.pushState(null, "", hash);
  announce();
};

export const replace = (hash: string): void => {
  window.history.replaceState(null, "", hash);
  announce();
};

type Listener = (event: Event) => void;

const listeners = new Set<Listener>();

const notify = (event: Event) => {
  for (const listener of [...listeners]) listener(event);
};

export const subscribeLocation = (listener: Listener): (() => void) => {
  if (listeners.size === 0) {
    window.addEventListener("hashchange", notify);
    window.addEventListener(PARAMS_EVENT, notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("hashchange", notify);
    window.removeEventListener(PARAMS_EVENT, notify);
  };
};

let cached: { hash: string; location: Location } | null = null;

const snapshot = (): Location => {
  if (cached?.hash === window.location.hash) return cached.location;
  const location = readLocation();
  cached = { hash: window.location.hash, location };
  return location;
};

const serverSnapshot = (): Location => readLocation();

export const useLocation = (): Location =>
  useSyncExternalStore(subscribeLocation, snapshot, serverSnapshot);

export const useRoute = (): string => useLocation().path;

const SAVED_KEY = "idx";
const RESTORE_MS = 1500;

let restoring = 0;
let settling = false;
let lastY = 0;

const restoreScroll = (y: number): void => {
  restoring += 1;
  const token = restoring;
  const deadline = performance.now() + RESTORE_MS;
  settling = true;
  lastY = y;
  const step = () => {
    if (token !== restoring) return;
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 1 && performance.now() < deadline)
      requestAnimationFrame(step);
    else settling = false;
  };
  step();
};

export const pendingRestoreY = (): number | null => (settling ? lastY : null);

export const cancelScrollRestore = (): void => {
  restoring += 1;
  settling = false;
};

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
    const onScroll = () => {
      if (!settling) lastY = window.scrollY;
    };
    const onChange = () => {
      positions.current.set(current.current, lastY);
      const state = window.history.state as Record<string, number> | null;
      const known = state && typeof state[SAVED_KEY] === "number";
      current.current = stamp();
      restoreScroll(known ? (positions.current.get(current.current) ?? 0) : 0);
    };
    window.addEventListener("hashchange", onChange);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("hashchange", onChange);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (!document.querySelector(".error-frame")) document.title = title;
    if (!first.current)
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    first.current = false;
  }, [title]);
};
