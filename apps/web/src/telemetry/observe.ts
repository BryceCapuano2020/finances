import { EVENT_DURATION_THRESHOLD_MS } from "./constants.ts";
import { type EventSample, type Interaction, toInteractions } from "./interactions.ts";
import { silently } from "./safe.ts";

const sample = (entry: PerformanceEventTiming): EventSample => ({
  interactionId: entry.interactionId,
  startTime: entry.startTime,
  duration: entry.duration,
  processingStart: entry.processingStart,
  processingEnd: entry.processingEnd,
  target: entry.target instanceof Element ? entry.target : null,
});

export const observeInteractions = (onInteractions: (found: Interaction[]) => void): void => {
  if (!PerformanceObserver.supportedEntryTypes?.includes("event")) return;
  const observer = new PerformanceObserver(
    silently((list: PerformanceObserverEntryList) =>
      onInteractions(toInteractions((list.getEntries() as PerformanceEventTiming[]).map(sample))),
    ),
  );
  const init: PerformanceObserverInit & { durationThreshold: number } = {
    type: "event",
    durationThreshold: EVENT_DURATION_THRESHOLD_MS,
    buffered: true,
  };
  observer.observe(init);
};
