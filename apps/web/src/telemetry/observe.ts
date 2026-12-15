import { EVENT_DURATION_THRESHOLD_MS } from "./constants.ts";
import { type EventSample, type Interaction, toInteractions } from "./interactions.ts";
import type { Keystrokes } from "./keystrokes.ts";
import { silently } from "./safe.ts";

const sample = (entry: PerformanceEventTiming, keystrokes: Keystrokes): EventSample => ({
  interactionId: entry.interactionId,
  startTime: entry.startTime,
  duration: entry.duration,
  processingStart: entry.processingStart,
  processingEnd: entry.processingEnd,
  target: entry.target instanceof Element ? entry.target : null,
  shortcutAction: entry.name === "keydown" ? keystrokes.actionAt(entry.startTime) : null,
});

export const observeInteractions = (
  onInteractions: (found: Interaction[]) => void,
  keystrokes: Keystrokes,
): void => {
  if (!PerformanceObserver.supportedEntryTypes?.includes("event")) return;
  const observer = new PerformanceObserver(
    silently((list: PerformanceObserverEntryList) =>
      onInteractions(
        toInteractions(
          (list.getEntries() as PerformanceEventTiming[]).map((entry) => sample(entry, keystrokes)),
        ),
      ),
    ),
  );
  const init: PerformanceObserverInit & { durationThreshold: number } = {
    type: "event",
    durationThreshold: EVENT_DURATION_THRESHOLD_MS,
    buffered: true,
  };
  observer.observe(init);
};
