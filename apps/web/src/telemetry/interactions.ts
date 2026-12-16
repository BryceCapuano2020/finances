import { type ActionName, isActionName } from "@finances/core";

export interface Closable {
  closest(selector: string): { getAttribute(name: string): string | null } | null;
}

export interface EventSample {
  interactionId: number;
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

const toInteraction = (entries: EventSample[]): Interaction | null => {
  const action = entries
    .map((e) => e.inputAction ?? actionOf(e.target))
    .find((name) => name !== null);
  if (action === undefined) return null;
  const main = longest(entries);
  return {
    action,
    startTime: main.startTime,
    processingStart: main.processingStart,
    processingEnd: main.processingEnd,
    endTime: main.startTime + main.duration,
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

export const requestWindowEnd = (
  i: Interaction,
  starts: readonly number[],
  settleMs: number,
): number => Math.min(i.endTime + settleMs, ...starts.filter((t) => t > i.startTime));
