import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createInputLog, watchInputs } from "./inputs.ts";

type Button = ReturnType<typeof button>;

const press = (key: string, extra: Record<string, boolean> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...extra,
});

const button = (action: string, shortcuts: string, disabled = false) => ({
  disabled,
  getAttribute: (name: string) => (name === "aria-keyshortcuts" ? shortcuts : null),
  closest: () => ({ getAttribute: () => action }),
});

// The action logged for a key pressed on a page with these elements.
const actionFor = (elements: Button[], key: ReturnType<typeof press>) => {
  const listeners = new Map<string, (e: unknown) => void>();
  const page = {
    addEventListener: (type: string, listener: (e: unknown) => void) =>
      listeners.set(type, listener),
    document: { querySelectorAll: () => elements },
  };
  const log = createInputLog(1);
  watchInputs(page as unknown as Window, log);
  listeners.get("keydown")?.({ ...key, timeStamp: 1, target: null });
  return log.actionAt(1);
};

describe("a shortcut press", () => {
  beforeAll(() => {
    vi.stubGlobal("HTMLElement", class {});
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const names = (declared: string, key: ReturnType<typeof press>) =>
    actionFor([button("review.confirm", declared)], key) === "review.confirm";

  it("ignores the case of the key and the order of modifiers", () => {
    expect(names("e", press("E"))).toBe(true);
    expect(names("Meta+Z", press("z", { metaKey: true }))).toBe(true);
    expect(names("Meta+Control+Z", press("z", { metaKey: true, ctrlKey: true }))).toBe(true);
    expect(names("ArrowRight", press("ArrowRight"))).toBe(true);
  });

  it("matches any alternative in the attribute", () => {
    expect(names("ArrowRight ArrowDown J", press("j"))).toBe(true);
    expect(names("Meta+Z Control+Z", press("z", { ctrlKey: true }))).toBe(true);
    expect(names("Control+Meta+Z", press("z", { ctrlKey: true }))).toBe(false);
    expect(names("E", press("r"))).toBe(false);
  });

  it("names the action of the element that declares the shortcut", () => {
    const page = [button("review.confirm", "E"), button("review.exclude", "X")];
    expect(actionFor(page, press("x"))).toBe("review.exclude");
  });

  it("skips disabled elements and unknown actions", () => {
    expect(actionFor([button("review.next", "J", true)], press("j"))).toBeNull();
    expect(actionFor([button("made.up", "J")], press("j"))).toBeNull();
    expect(actionFor([], press("j"))).toBeNull();
  });
});

describe("input log", () => {
  it("finds an action by event time and forgets old ones", () => {
    const log = createInputLog(2);
    log.record(100, "review.confirm");
    log.record(200, "review.exclude");
    expect(log.actionAt(100.4)).toBe("review.confirm");
    expect(log.actionAt(150)).toBeNull();
    log.record(300, "review.next");
    expect(log.actionAt(100)).toBeNull();
    expect(log.actionAt(300)).toBe("review.next");
  });

  it("finds the latest press of an action at or before a time, within a span", () => {
    const log = createInputLog(8);
    log.record(100, "transactions.search");
    log.record(180, "transactions.filter");
    log.record(200, "transactions.search");
    expect(log.pressBefore("transactions.search", 230, 150)).toBe(200);
    expect(log.pressBefore("transactions.search", 190, 150)).toBe(100);
    expect(log.pressBefore("transactions.search", 400, 150)).toBeNull();
    expect(log.pressBefore("transactions.search", 90, 150)).toBeNull();
    expect(log.pressBefore("review.next", 230, 150)).toBeNull();
  });
});
