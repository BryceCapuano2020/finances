import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { exitMs } from "../lib/motion.ts";
import { readLocation, subscribeLocation } from "../router.ts";

const HOLD_LIMIT_MS = 1200;

interface Gate {
  add(): void;
  remove(): void;
}

const GateContext = createContext<Gate | null>(null);

export const useRouteReady = (ready: boolean): void => {
  const gate = useContext(GateContext);
  useLayoutEffect(() => {
    if (ready || !gate) return;
    gate.add();
    return gate.remove;
  }, [ready, gate]);
};

let skeletonGhost: HTMLElement | null = null;

export const keepSkeletonRef = (el: HTMLElement | null) => {
  if (!el) return;
  return () => {
    skeletonGhost = el.cloneNode(true) as HTMLElement;
  };
};

const fadeOut = (ghost: HTMLElement): void => {
  ghost.classList.add("leaving");
  setTimeout(() => ghost.remove(), exitMs());
};

const makeGhost = (slot: HTMLElement): HTMLElement => {
  const ghost = slot.cloneNode(true) as HTMLElement;
  ghost.classList.remove("route-in");
  ghost.classList.add("route-ghost");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("aria-hidden", "true");
  for (const el of ghost.querySelectorAll("[id]")) el.removeAttribute("id");
  return ghost;
};

const fadeIn = (slot: HTMLElement): void => {
  slot.classList.remove("route-in");
  void slot.offsetWidth;
  slot.classList.add("route-in");
};

export const RouteStage = ({ routeKey, children }: { routeKey: string; children: ReactNode }) => {
  const slot = useRef<HTMLDivElement>(null);
  const shown = useRef(routeKey);
  const waiting = useRef(0);
  const holding = useRef(false);
  const limit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = useRef<() => void>(() => {});
  const arrival = useRef<MutationObserver | null>(null);
  const trigger = useRef<Element | null>(null);
  const settle = useRef<() => void>(() => {});

  release.current = () => {
    const el = slot.current;
    if (!el || !holding.current) return;
    holding.current = false;
    clearTimeout(limit.current);
    el.removeAttribute("data-hold");
    for (const ghost of document.querySelectorAll(".content > .route-ghost")) ghost.remove();
    el.style.height = "";
    fadeIn(el);
    // React puts focus back on the element that had it before a commit ends. Focus the heading
    // after the commit, or the link that was used to navigate takes focus back.
    queueMicrotask(() => settle.current());
  };

  // The screen's code can arrive after the hold is released, so the heading may not exist yet.
  // Keep watching until it shows, then move focus once.
  settle.current = () => {
    const el = slot.current;
    if (!el || !arrival.current || el.hasAttribute("data-hold")) return;
    const done = () => {
      arrival.current?.disconnect();
      arrival.current = null;
    };
    // Focus that moved somewhere other than the navigation trigger belongs to the user.
    const active = document.activeElement;
    if (active && active !== document.body && active !== trigger.current) return done();
    // While the new screen loads, React keeps the old heading in the tree but hidden.
    const heading = [...el.querySelectorAll<HTMLElement>("h1")].find(
      (h) => h.checkVisibility?.() ?? h.getClientRects().length > 0,
    );
    if (!heading) {
      if (!el.querySelector(".skeleton:not(.leaving)")) done();
      return;
    }
    heading.focus({ preventScroll: true });
    done();
  };

  const gate = useRef<Gate>({
    add: () => {
      waiting.current += 1;
    },
    remove: () => {
      waiting.current -= 1;
      if (waiting.current === 0) release.current();
    },
  });

  useEffect(() => {
    const hold = () => {
      const el = slot.current;
      if (!el || holding.current || readLocation().path === shown.current) return;
      const frame = el.getBoundingClientRect();
      const layer = el.closest<HTMLElement>(".content");
      if (!layer) return;
      holding.current = true;
      trigger.current = document.activeElement;
      arrival.current?.disconnect();
      arrival.current = new MutationObserver(() => settle.current());
      arrival.current.observe(el, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "hidden"],
      });
      const origin = layer.getBoundingClientRect();
      const ghost = makeGhost(el);
      ghost.style.cssText = `left:${frame.left - origin.left}px;top:${frame.top - origin.top}px;width:${frame.width}px;gap:${getComputedStyle(el).rowGap}`;
      layer.append(ghost);
      el.style.height = `${frame.height}px`;
      el.setAttribute("data-hold", "");
      limit.current = setTimeout(() => release.current(), HOLD_LIMIT_MS);
    };
    const stop = subscribeLocation((event) => {
      if (event.type === "hashchange") hold();
    });
    return () => {
      stop();
      arrival.current?.disconnect();
      clearTimeout(limit.current);
    };
  }, []);

  useLayoutEffect(() => {
    const mounting = shown.current === routeKey && !holding.current;
    shown.current = routeKey;
    if (holding.current) {
      if (waiting.current === 0) release.current();
    } else if (mounting && slot.current) fadeIn(slot.current);
  }, [routeKey]);

  useLayoutEffect(() => {
    if (!skeletonGhost || !slot.current) return;
    slot.current.prepend(skeletonGhost);
    fadeOut(skeletonGhost);
    skeletonGhost = null;
  }, []);

  return (
    <GateContext.Provider value={gate.current}>
      <div ref={slot} className="route-slot">
        {children}
      </div>
    </GateContext.Provider>
  );
};
