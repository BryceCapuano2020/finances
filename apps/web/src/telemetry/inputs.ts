import { type ActionName, isActionName } from "@finances/core";
import { actionOf, type Closable } from "./interactions.ts";
import { createRingBuffer } from "./ringBuffer.ts";
import { silently } from "./safe.ts";

const MODIFIERS = ["control", "alt", "meta"] as const;
const SAME_EVENT_MS = 1;

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

interface ShortcutElement {
  disabled?: boolean;
  getAttribute(name: string): string | null;
  closest(selector: string): { getAttribute(name: string): string | null } | null;
}

export interface ShortcutScope {
  querySelectorAll(selector: string): Iterable<ShortcutElement>;
}

const combine = (held: readonly string[], key: string): string =>
  [...MODIFIERS.filter((m) => held.includes(m)), key].join("+");

export const shortcutOf = (e: KeyLike): string =>
  combine(
    [e.ctrlKey ? "control" : "", e.altKey ? "alt" : "", e.metaKey ? "meta" : ""],
    e.key.toLowerCase(),
  );

const normalize = (token: string): string => {
  const parts = token.toLowerCase().split("+");
  return combine(parts.slice(0, -1), parts.at(-1) ?? "");
};

export const declares = (attribute: string | null, shortcut: string): boolean =>
  (attribute ?? "").split(/\s+/).some((token) => token !== "" && normalize(token) === shortcut);

export const resolveShortcut = (scope: ShortcutScope, shortcut: string): ActionName | null => {
  for (const element of scope.querySelectorAll("[aria-keyshortcuts]")) {
    if (element.disabled || !declares(element.getAttribute("aria-keyshortcuts"), shortcut))
      continue;
    const name = element.closest("[data-action]")?.getAttribute("data-action") ?? null;
    if (name !== null && isActionName(name)) return name;
  }
  return null;
};

export const createInputLog = (size: number) => {
  const ring = createRingBuffer<{ time: number; action: ActionName }>(size);
  return {
    record: (time: number, action: ActionName): void => ring.push({ time, action }),
    times: (): number[] => ring.items.map((k) => k.time),
    actionAt: (time: number): ActionName | null =>
      ring.items.find((k) => Math.abs(k.time - time) <= SAME_EVENT_MS)?.action ?? null,
    // The latest press of the action (a click or a keydown) at or before `time`, within `withinMs`.
    pressBefore: (action: ActionName, time: number, withinMs: number): number | null =>
      ring.items.reduce<number | null>(
        (latest, k) =>
          k.action === action && k.time <= time && time - k.time <= withinMs
            ? Math.max(latest ?? k.time, k.time)
            : latest,
        null,
      ),
  };
};

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea, select"));

export type InputLog = ReturnType<typeof createInputLog>;

export type ActionListener = (action: ActionName, time: number) => void;

const remember = (
  log: InputLog,
  time: number,
  action: ActionName | null,
  onAction?: ActionListener,
): void => {
  if (action === null) return;
  log.record(time, action);
  onAction?.(action, time);
};

export const watchInputs = (scope: Window, log: InputLog, onAction?: ActionListener): void => {
  const options = { capture: true, passive: true };
  scope.addEventListener(
    "click",
    silently((e: MouseEvent) =>
      remember(log, e.timeStamp, actionOf(e.target as Closable | null), onAction),
    ),
    options,
  );
  scope.addEventListener(
    "keydown",
    silently((e: KeyboardEvent) => {
      const shortcut = isEditable(e.target) ? null : resolveShortcut(scope.document, shortcutOf(e));
      remember(log, e.timeStamp, shortcut ?? actionOf(e.target as Closable | null), onAction);
    }),
    options,
  );
};
