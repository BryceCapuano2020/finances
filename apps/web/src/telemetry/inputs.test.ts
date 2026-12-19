import { describe, expect, it } from "vitest";
import { createInputLog, declares, resolveShortcut, shortcutOf } from "./inputs.ts";

const press = (key: string, extra: Partial<Parameters<typeof shortcutOf>[0]> = {}) => ({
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

describe("shortcutOf", () => {
  it("lowercases the key and orders modifiers", () => {
    expect(shortcutOf(press("E"))).toBe("e");
    expect(shortcutOf(press("z", { metaKey: true }))).toBe("meta+z");
    expect(shortcutOf(press("z", { metaKey: true, ctrlKey: true }))).toBe("control+meta+z");
    expect(shortcutOf(press("ArrowRight"))).toBe("arrowright");
  });
});

describe("declares", () => {
  it("matches any alternative in the attribute", () => {
    expect(declares("ArrowRight ArrowDown J", "j")).toBe(true);
    expect(declares("Meta+Z Control+Z", "control+z")).toBe(true);
    expect(declares("Control+Meta+Z", "meta+control+z")).toBe(false);
    expect(declares("E", "r")).toBe(false);
    expect(declares(null, "e")).toBe(false);
  });
});

describe("resolveShortcut", () => {
  const page = (...found: ReturnType<typeof button>[]) => ({ querySelectorAll: () => found });

  it("names the action of the element that declares the shortcut", () => {
    expect(
      resolveShortcut(page(button("review.confirm", "E"), button("review.exclude", "X")), "x"),
    ).toBe("review.exclude");
  });

  it("skips disabled elements and unknown actions", () => {
    expect(resolveShortcut(page(button("review.next", "J", true)), "j")).toBeNull();
    expect(resolveShortcut(page(button("made.up", "J")), "j")).toBeNull();
    expect(resolveShortcut(page(), "j")).toBeNull();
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
