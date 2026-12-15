import { type ActionName, isActionName } from "@finances/core";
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
  return combine(parts.slice(0, -1), parts[parts.length - 1]);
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

export const createKeystrokeLog = (size: number) => {
  const ring = createRingBuffer<{ time: number; action: ActionName }>(size);
  return {
    record: (time: number, action: ActionName): void => ring.push({ time, action }),
    actionAt: (time: number): ActionName | null =>
      ring.items.find((k) => Math.abs(k.time - time) <= SAME_EVENT_MS)?.action ?? null,
  };
};

export type Keystrokes = ReturnType<typeof createKeystrokeLog>;

export const watchKeystrokes = (scope: Document, log: Keystrokes): void =>
  scope.addEventListener(
    "keydown",
    silently((e: KeyboardEvent) => {
      const action = resolveShortcut(scope, shortcutOf(e));
      if (action !== null) log.record(e.timeStamp, action);
    }),
    { capture: true, passive: true },
  );
