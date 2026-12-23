import { describe, expect, it } from "vitest";
import { createTraceLog } from "./trace.ts";

const REQUEST_WINDOW_MS = 1500;
const ERROR_WINDOW_MS = 30_000;

const setup = () => {
  let now = 1000;
  let n = 0;
  const log = createTraceLog(
    () => `t${++n}`,
    () => now,
  );
  return {
    log,
    at: (t: number) => {
      now = t;
    },
  };
};

describe("trace log", () => {
  it("gives requests inside an action window its trace", () => {
    const { log, at } = setup();
    const id = log.begin("review.confirm", 1000);
    at(1000 + REQUEST_WINDOW_MS);
    expect(log.forRequest()).toBe(id);
    expect(log.forRequest()).toBe(id);
  });

  it("gives a request outside any action its own trace", () => {
    const { log, at } = setup();
    log.begin("review.confirm", 1000);
    at(1000 + REQUEST_WINDOW_MS + 1);
    const a = log.forRequest();
    expect(a).not.toBe(log.forRequest());
  });

  it("remembers the action for errors for longer", () => {
    const { log, at } = setup();
    log.begin("budget.set-planned", 1000);
    at(1000 + ERROR_WINDOW_MS);
    expect(log.current()?.action).toBe("budget.set-planned");
    at(1000 + ERROR_WINDOW_MS + 1);
    expect(log.current()).toBeNull();
  });

  it("finds the trace of an interaction by action and time", () => {
    const { log } = setup();
    const id = log.begin("search.open", 500);
    log.begin("category.open", 900);
    expect(log.traceOf("search.open", 510)).toBe(id);
    expect(log.traceOf("search.open", 700)).toBeUndefined();
  });
});
