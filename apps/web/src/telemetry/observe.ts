import { EVENT_DURATION_THRESHOLD_MS, SEEN_INTERACTIONS } from "./constants.ts";
import type { InputLog } from "./inputs.ts";
import { type EventSample, type Interaction, toInteraction } from "./interactions.ts";
import { silently } from "./safe.ts";

const sample = (entry: PerformanceEventTiming, inputs: InputLog): EventSample => ({
  interactionId: entry.interactionId,
  name: entry.name,
  startTime: entry.startTime,
  duration: entry.duration,
  processingStart: entry.processingStart,
  processingEnd: entry.processingEnd,
  target: entry.target instanceof Element ? entry.target : null,
  inputAction: inputs.actionAt(entry.startTime),
});

interface Seen {
  entries: EventSample[];
  interaction: Interaction;
}

// The entries of one interaction can arrive in different batches: the pointer events of a tap
// are reported once their frame is shown, the click with a later frame. An interaction is
// reported once, when first seen. Entries that arrive later are merged into that same object,
// so it is complete by the time its request window is read after the settle time. An entry that
// arrives after the point was already emitted updates the object but never emits a second,
// partial point, because the id is already known.
export const createInteractionCollector = (onInteractions: (found: Interaction[]) => void) => {
  const seen = new Map<number, Seen>();
  return (batch: readonly EventSample[]): void => {
    const ids = new Set(batch.filter((e) => e.interactionId > 0).map((e) => e.interactionId));
    const found: Interaction[] = [];
    for (const id of ids) {
      const known = seen.get(id);
      const entries = [...(known?.entries ?? []), ...batch.filter((e) => e.interactionId === id)];
      const interaction = toInteraction(entries);
      if (known && interaction) {
        known.entries = entries;
        Object.assign(known.interaction, interaction);
      } else if (interaction) {
        seen.set(id, { entries, interaction });
        found.push(interaction);
      }
    }
    for (const id of seen.keys()) {
      if (seen.size <= SEEN_INTERACTIONS) break;
      seen.delete(id);
    }
    if (found.length > 0) onInteractions(found);
  };
};

// Returns a function that hands over the entries the browser has queued but not yet delivered.
export const observeInteractions = (
  onInteractions: (found: Interaction[]) => void,
  inputs: InputLog,
): (() => void) => {
  if (!PerformanceObserver.supportedEntryTypes?.includes("event")) return () => undefined;
  const collect = createInteractionCollector(onInteractions);
  const deliver = (entries: PerformanceEntryList): void =>
    collect((entries as PerformanceEventTiming[]).map((entry) => sample(entry, inputs)));
  const observer = new PerformanceObserver(
    silently((list: PerformanceObserverEntryList) => deliver(list.getEntries())),
  );
  const init: PerformanceObserverInit & { durationThreshold: number } = {
    type: "event",
    durationThreshold: EVENT_DURATION_THRESHOLD_MS,
    buffered: true,
  };
  observer.observe(init);
  return silently(() => deliver(observer.takeRecords()));
};
