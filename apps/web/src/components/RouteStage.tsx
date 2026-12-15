import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { exitMs } from "../lib/motion.ts";
import { readLocation } from "../router.ts";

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

const HEADING_STYLES = [
  "font",
  "letter-spacing",
  "color",
  "margin",
  "text-transform",
  "flex",
] as const;

const asPlainText = (live: Element, copy: Element): void => {
  const style = getComputedStyle(live);
  const plain = document.createElement("div");
  plain.className = copy.className;
  plain.textContent = copy.textContent;
  for (const name of HEADING_STYLES) plain.style.setProperty(name, style.getPropertyValue(name));
  copy.replaceWith(plain);
};

const makeGhost = (stage: HTMLElement): HTMLElement => {
  const ghost = stage.cloneNode(true) as HTMLElement;
  const live = stage.querySelectorAll("h1");
  ghost.querySelectorAll("h1").forEach((copy, i) => {
    const source = live[i];
    if (source) asPlainText(source, copy);
  });
  ghost.removeAttribute("data-hold");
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
  const stage = useRef<HTMLDivElement>(null);
  const shown = useRef(routeKey);
  const waiting = useRef(0);
  const holding = useRef(false);
  const limit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = useRef<() => void>(() => {});

  release.current = () => {
    const el = slot.current;
    if (!el || !holding.current) return;
    holding.current = false;
    clearTimeout(limit.current);
    stage.current?.removeAttribute("data-hold");
    for (const ghost of el.querySelectorAll(":scope > .route-ghost")) ghost.remove();
    fadeIn(el);
    const heading = el.querySelector<HTMLElement>("h1");
    if (heading && !el.closest("main")?.contains(document.activeElement))
      heading.focus({ preventScroll: true });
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
      const live = stage.current;
      if (!el || !live || holding.current || readLocation().path === shown.current) return;
      holding.current = true;
      live.before(makeGhost(live));
      live.setAttribute("data-hold", "");
      limit.current = setTimeout(() => release.current(), HOLD_LIMIT_MS);
    };
    window.addEventListener("hashchange", hold);
    return () => {
      window.removeEventListener("hashchange", hold);
      clearTimeout(limit.current);
    };
  }, []);

  useLayoutEffect(() => {
    shown.current = routeKey;
    if (!holding.current && slot.current) fadeIn(slot.current);
    else if (waiting.current === 0) release.current();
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
        <div ref={stage} className="route-stage">
          {children}
        </div>
      </div>
    </GateContext.Provider>
  );
};
