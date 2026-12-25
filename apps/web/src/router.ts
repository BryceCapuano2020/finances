import { useEffect, useRef, useSyncExternalStore } from "react";
import { buildHash, parseHash, redirectFor, redirectHash } from "./lib/hashRoute.ts";

export interface Location {
  path: string;
  params: URLSearchParams;
}

type HistoryState = Record<string, unknown> | null;

const REPLACE_GAP_MS = 200;

let pending: { from: string; to: string; state: HistoryState } | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;
let lastReplaceAt = Number.NEGATIVE_INFINITY;

const PENDING_KEY = "pendingReplace";

// A reload starts from the address bar URL before our deferred write lands, so every deferred
// replace is also kept in sessionStorage and applied on the next load. It stays after the write
// too, because a reload already under way may have read the old URL. Any later write, link or back forgets it.
const stash = (write: NonNullable<typeof pending>): void => {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(write));
  } catch {
    // storage is only a reload safety net
  }
};

const unstash = (): void => {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // storage is only a reload safety net
  }
};

const restorePending = (): void => {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return;
    sessionStorage.removeItem(PENDING_KEY);
    const write = JSON.parse(raw) as NonNullable<typeof pending>;
    if (write.from === window.location.hash)
      window.history.replaceState(write.state ?? null, "", write.to);
  } catch {
    // ignore unreadable storage
  }
};

if (typeof window !== "undefined") {
  restorePending();
  // A link or back/forward changes the address without passing through a write above.
  window.addEventListener("hashchange", unstash);
}

const currentHash = (): string =>
  pending && pending.from === window.location.hash ? pending.to : window.location.hash;

const flushParams = (): void => {
  clearTimeout(pendingTimer);
  const write = pending;
  pending = null;
  if (!write || write.from !== window.location.hash) return;
  lastReplaceAt = performance.now();
  window.history.replaceState(write.state, "", write.to);
};

let armed = false;

const flushOnLeave = (): void => {
  if (armed) return;
  armed = true;
  window.addEventListener("pagehide", flushParams);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushParams();
  });
};

const replaceSoon = (url: string, state: HistoryState): void => {
  const from = pending && pending.from === window.location.hash ? pending.from : null;
  const wait = lastReplaceAt + REPLACE_GAP_MS - performance.now();
  if (from === null && wait <= 0) {
    lastReplaceAt = performance.now();
    window.history.replaceState(state, "", url);
    return;
  }
  flushOnLeave();
  pending = { from: from ?? window.location.hash, to: url, state };
  stash(pending);
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(flushParams, Math.max(wait, 0));
};

export const readLocation = (): Location => {
  if (typeof window === "undefined") return { path: "/spending", params: new URLSearchParams() };
  const here = parseHash(currentHash());
  const target = redirectFor(here.path, here.params);
  if (target) {
    window.history.replaceState(null, "", redirectHash(target, here.params));
    return parseHash(window.location.hash);
  }
  return here;
};

export const PARAMS_EVENT = "paramschange";

const announce = () => window.dispatchEvent(new Event(PARAMS_EVENT));

export const setParams = (
  params: URLSearchParams,
  mode: "push" | "replace",
  state: HistoryState = null,
): void => {
  const url = buildHash(readLocation().path, params);
  if (url === currentHash()) return;
  unstash();
  if (mode === "replace") replaceSoon(url, state);
  else {
    flushParams();
    window.history.pushState(state, "", url);
  }
  announce();
};

let shownEntry = 0;

export const pushState = (state: Record<string, unknown>): void => {
  flushParams();
  const here = { [SAVED_KEY]: shownEntry, ...window.history.state };
  window.history.replaceState(here, "");
  window.history.pushState({ ...here, ...state }, "");
};

export const back = (): void => {
  flushParams();
  window.history.back();
};

export const navigate = (hash: string): void => {
  unstash();
  flushParams();
  window.history.pushState(null, "", hash);
  announce();
};

export const replace = (hash: string, state: HistoryState = null): void => {
  unstash();
  flushParams();
  window.history.replaceState(state, "", hash);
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
  const hash = currentHash();
  if (cached?.hash === hash) return cached.location;
  const location = readLocation();
  cached = { hash: currentHash(), location };
  return location;
};

const serverSnapshot = (): Location => readLocation();

export const useLocation = (): Location =>
  useSyncExternalStore(subscribeLocation, snapshot, serverSnapshot);

/**
 * One query parameter. The component re-renders only when this parameter changes, so opening a
 * drawer (which sets other parameters) does not re-render a screen that reads only its period.
 */
export const useParam = (name: string): string | null =>
  useSyncExternalStore(
    subscribeLocation,
    () => snapshot().params.get(name),
    () => readLocation().params.get(name),
  );

export const useRoute = (): string => useLocation().path;

const SAVED_KEY = "idx";
const RESTORE_MS = 1500;

let restoring = 0;
let settling = false;
let lastY = 0;

// A press, wheel or key means the person has taken over: the restore must not scroll the page
// out from under a click that is already under way.
const TAKEOVER = ["pointerdown", "wheel", "keydown", "touchstart"] as const;

const restoreScroll = (y: number): void => {
  restoring += 1;
  const token = restoring;
  const deadline = performance.now() + RESTORE_MS;
  settling = true;
  lastY = y;
  const stop = () => {
    if (token !== restoring) return;
    lastY = window.scrollY;
    cancelScrollRestore();
  };
  for (const type of TAKEOVER)
    window.addEventListener(type, stop, { capture: true, once: true, passive: true });
  const release = () => {
    for (const type of TAKEOVER) window.removeEventListener(type, stop, { capture: true });
  };
  const step = () => {
    if (token !== restoring) return release();
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 1 && performance.now() < deadline)
      requestAnimationFrame(step);
    else {
      settling = false;
      release();
    }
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
    shownEntry = current.current;
    const onScroll = () => {
      if (!settling) lastY = window.scrollY;
    };
    const onChange = () => {
      positions.current.set(current.current, lastY);
      const state = window.history.state as Record<string, number> | null;
      const known = state && typeof state[SAVED_KEY] === "number";
      current.current = stamp();
      shownEntry = current.current;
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
    // Focus already on a control in the page or an open panel (a ?focus= link put
    // it there) stays; the heading takes it only when nothing deeper has it.
    const held = document.activeElement?.closest(".drawer, main");
    const deeper = held && document.activeElement !== held;
    if (!first.current && !deeper)
      document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    first.current = false;
  }, [title]);
};
