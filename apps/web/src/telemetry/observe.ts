import { EVENT_DURATION_THRESHOLD_MS } from "./constants.ts";
import type { InputLog } from "./inputs.ts";
import { type EventSample, type Interaction, toInteractions } from "./interactions.ts";
import { silently } from "./safe.ts";

const sample = (entry: PerformanceEventTiming, inputs: InputLog): EventSample => ({
  interactionId: entry.interactionId,
  startTime: entry.startTime,
  duration: entry.duration,
  processingStart: entry.processingStart,
  processingEnd: entry.processingEnd,
  target: entry.target instanceof Element ? entry.target : null,
  inputAction: inputs.actionAt(entry.startTime),
});

export const observeInteractions = (
  onInteractions: (found: Interaction[]) => void,
  inputs: InputLog,
): void => {
  if (!PerformanceObserver.supportedEntryTypes?.includes("event")) return;
  const observer = new PerformanceObserver(
    silently((list: PerformanceObserverEntryList) =>
      onInteractions(
        toInteractions(
          (list.getEntries() as PerformanceEventTiming[]).map((entry) => sample(entry, inputs)),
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
