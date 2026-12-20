import { type ActionName, isActionName } from "@finances/core";

// Two timestamps this close are the same event.
export const SAME_EVENT_MS = 1;

export interface Closable {
  closest(selector: string): { getAttribute(name: string): string | null } | null;
}

export interface EventSample {
  interactionId: number;
  // The event's type, such as "keydown" or "click". Samples built without it count as responses.
  name?: string;
  startTime: number;
  duration: number;
  processingStart: number;
  processingEnd: number;
  target: Closable | null;
  inputAction?: ActionName | null;
}

export interface Interaction {
  action: ActionName;
  startTime: number;
  processingStart: number;
  processingEnd: number;
  endTime: number;
  // Start times of the events that make up this interaction (pointer down, click, ...).
  eventTimes: number[];
}

export interface Split {
  durationMs: number;
  inputDelayMs: number;
  processingMs: number;
  presentationMs: number;
}

export const actionOf = (target: Closable | null): ActionName | null => {
  const name = target?.closest("[data-action]")?.getAttribute("data-action") ?? null;
  return name !== null && isActionName(name) ? name : null;
};

const longest = (entries: EventSample[]): EventSample =>
  entries.reduce((a, b) => (b.duration > a.duration ? b : a));

export const toInteraction = (entries: EventSample[]): Interaction | null => {
  const action = entries
    .map((e) => e.inputAction ?? actionOf(e.target))
    .find((name) => name !== null);
  if (action === undefined) return null;
  // An action starts at the click or key press that logged it. The pointer press before a click
  // starts earlier and would add the time the finger or mouse button was held to the action.
  const pressed = entries.filter((e) => e.inputAction);
  const main = longest(pressed.length > 0 ? pressed : entries);
  // A key release comes after the response to the press. Its frame can be drawn well after the
  // press was shown, so counting it would add the time the key was held, and any delay in
  // delivering the release, to the action. A release counts only when nothing else was reported.
  const responses = entries.filter((e) => e.name !== "keyup");
  const ended = responses.length > 0 ? responses : entries;
  return {
    action,
    startTime: main.startTime,
    processingStart: main.processingStart,
    processingEnd: main.processingEnd,
    endTime: Math.max(...ended.map((e) => e.startTime + e.duration)),
    eventTimes: entries.map((e) => e.startTime),
  };
};

export const toInteractions = (entries: readonly EventSample[]): Interaction[] => {
  const groups = new Map<number, EventSample[]>();
  for (const entry of entries) {
    if (entry.interactionId > 0)
      groups.set(entry.interactionId, [...(groups.get(entry.interactionId) ?? []), entry]);
  }
  return [...groups.values()].flatMap((group) => toInteraction(group) ?? []);
};

export const splitInteraction = (i: Interaction): Split => {
  const processingStart = Math.max(i.startTime, i.processingStart);
  const processingEnd = Math.max(processingStart, i.processingEnd);
  const endTime = Math.max(processingEnd, i.endTime);
  return {
    durationMs: endTime - i.startTime,
    inputDelayMs: processingStart - i.startTime,
    processingMs: processingEnd - processingStart,
    presentationMs: endTime - processingEnd,
  };
};

// Event timing reports an interaction only after it ends, so a next action that began inside
// the window may not be in `starts` yet. `presses` are input times logged as they happen. The
// interaction's own events are skipped by time, not by position: under load the next press can
// land before this interaction has finished painting.
export const requestWindowEnd = (
  i: Interaction,
  starts: readonly number[],
  presses: readonly number[],
  settleMs: number,
): number =>
  Math.min(
    i.endTime + settleMs,
    ...starts.filter((t) => t > i.startTime),
    ...presses.filter(
      (t) => t > i.startTime && !i.eventTimes.some((e) => Math.abs(e - t) <= SAME_EVENT_MS),
    ),
  );

// Event timing reports only the events that ran 16 ms or longer. Under load a key's keyup can be
// the only one reported, and the request its keydown sent began before that event. `pressedAt` is
// the logged press of the same action that began the interaction, if any.
export const requestWindowStart = (i: Interaction, pressedAt: number | null): number =>
  pressedAt === null ? i.startTime : Math.min(i.startTime, pressedAt);
