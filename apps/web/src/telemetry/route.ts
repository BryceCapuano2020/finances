import { parseHash } from "../lib/hashRoute.ts";
import { PARAMS_EVENT } from "../router.ts";
import type { Interaction } from "./interactions.ts";
import { silently } from "./safe.ts";

export const currentPath = (): string => parseHash(window.location.hash).path;

export const watchRoutes = (
  onRoute: (route: Interaction) => void,
  onStart?: (startTime: number) => void,
): void => {
  let path = currentPath();
  const onChange = silently(() => {
    const next = currentPath();
    if (next === path) return;
    path = next;
    const startTime = performance.now();
    onStart?.(startTime);
    requestAnimationFrame(() => {
      const processingEnd = performance.now();
      requestAnimationFrame(
        silently(() =>
          onRoute({
            action: "nav.route",
            startTime,
            processingStart: startTime,
            processingEnd,
            endTime: performance.now(),
            eventTimes: [],
          }),
        ),
      );
    });
  });
  window.addEventListener("hashchange", onChange);
  window.addEventListener(PARAMS_EVENT, onChange);
};
