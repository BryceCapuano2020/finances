import { describe, expect, it } from "vitest";
import {
  actionOf,
  type EventSample,
  requestWindowEnd,
  requestWindowStart,
  splitInteraction,
  toInteraction,
} from "./interactions.ts";

const target = (action: string | null) => ({
  closest: () => (action === null ? null : { getAttribute: () => action }),
});

const toInteractions = (entries: EventSample[]) => {
  const ids = new Set(entries.map((e) => e.interactionId).filter((id) => id > 0));
  return [...ids].flatMap(
    (id) => toInteraction(entries.filter((e) => e.interactionId === id)) ?? [],
  );
};

const entry = (over: Partial<EventSample> = {}) => ({
  interactionId: 1,
  startTime: 100,
  duration: 80,
  processingStart: 110,
  processingEnd: 150,
  target: target("review.confirm"),
  ...over,
});

describe("actionOf", () => {
  it("reads the nearest named ancestor", () => {
    expect(actionOf(target("budget.set-planned"))).toBe("budget.set-planned");
  });

  it("drops unnamed, unknown and missing targets", () => {
    expect(actionOf(target(null))).toBeNull();
    expect(actionOf(target("made.up"))).toBeNull();
    expect(actionOf(null)).toBeNull();
  });
});

describe("toInteractions", () => {
  it("groups entries by interaction id and keeps the longest", () => {
    const result = toInteractions([
      entry({ startTime: 100, duration: 40, processingStart: 105, processingEnd: 120 }),
      entry({ startTime: 160, duration: 96, processingStart: 170, processingEnd: 200 }),
    ]);
    expect(result).toEqual([
      {
        action: "review.confirm",
        startTime: 160,
        processingStart: 170,
        processingEnd: 200,
        endTime: 256,
        eventTimes: [100, 160],
      },
    ]);
  });

  it("starts a click at the click, not at the pointer press before it", () => {
    const result = toInteractions([
      entry({ startTime: 100, duration: 180, processingStart: 100, processingEnd: 101 }),
      entry({
        startTime: 190,
        duration: 90,
        processingStart: 191,
        processingEnd: 230,
        inputAction: "review.confirm",
      }),
    ]);
    expect(result).toEqual([
      {
        action: "review.confirm",
        startTime: 190,
        processingStart: 191,
        processingEnd: 230,
        endTime: 280,
        eventTimes: [100, 190],
      },
    ]);
  });

  it("ends a key press at the latest paint of its events, not only the keydown's", () => {
    const result = toInteractions([
      entry({
        startTime: 100,
        duration: 20,
        processingStart: 101,
        processingEnd: 110,
        inputAction: "review.confirm",
      }),
      entry({ startTime: 180, duration: 120, processingStart: 181, processingEnd: 250 }),
    ]);
    expect(result).toEqual([
      {
        action: "review.confirm",
        startTime: 100,
        processingStart: 101,
        processingEnd: 110,
        endTime: 300,
        eventTimes: [100, 180],
      },
    ]);
  });

  it("leaves the key release out of the end when the press has its own paint", () => {
    const result = toInteractions([
      entry({
        name: "keydown",
        startTime: 100,
        duration: 40,
        processingStart: 101,
        processingEnd: 120,
        inputAction: "review.confirm",
      }),
      entry({
        name: "keyup",
        startTime: 150,
        duration: 200,
        processingStart: 151,
        processingEnd: 152,
      }),
    ]);
    expect(result[0]?.endTime).toBe(140);
    expect(result[0]?.eventTimes).toEqual([100, 150]);
  });

  it("uses the key release when it is the only event reported", () => {
    const result = toInteractions([entry({ name: "keyup", startTime: 150, duration: 60 })]);
    expect(result[0]?.endTime).toBe(210);
  });

  it("keeps separate interactions apart", () => {
    const result = toInteractions([
      entry({ interactionId: 1, target: target("budget.change-month") }),
      entry({ interactionId: 2, target: target("category.open") }),
    ]);
    expect(result.map((i) => i.action)).toEqual(["budget.change-month", "category.open"]);
  });

  it("ignores entries without an interaction id and unnamed interactions", () => {
    expect(
      toInteractions([
        entry({ interactionId: 0 }),
        entry({ interactionId: 3, target: target(null) }),
      ]),
    ).toEqual([]);
  });

  it("takes the name from any entry of the interaction that has a target", () => {
    const result = toInteractions([
      entry({ duration: 200, target: null }),
      entry({ duration: 40 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.action).toBe("review.confirm");
  });
});

describe("splitInteraction", () => {
  it("splits duration into input delay, processing and presentation", () => {
    const split = splitInteraction({
      action: "review.confirm",
      startTime: 100,
      processingStart: 110,
      processingEnd: 150,
      endTime: 180,
      eventTimes: [100],
    });
    expect(split).toEqual({
      durationMs: 80,
      inputDelayMs: 10,
      processingMs: 40,
      presentationMs: 30,
    });
    expect(split.inputDelayMs + split.processingMs + split.presentationMs).toBe(split.durationMs);
  });

  it("never goes negative", () => {
    const split = splitInteraction({
      action: "category.open",
      startTime: 100,
      processingStart: 90,
      processingEnd: 85,
      endTime: 95,
      eventTimes: [100],
    });
    expect(Math.min(...Object.values(split))).toBeGreaterThanOrEqual(0);
  });
});

describe("shortcut interactions", () => {
  it("names a key press through its shortcut when the target is unnamed", () => {
    const result = toInteractions([
      entry({ target: target(null), inputAction: "review.exclude" }),
      entry({ target: target(null), inputAction: null }),
    ]);
    expect(result.map((i) => i.action)).toEqual(["review.exclude"]);
  });

  it("prefers the shortcut over the focused target", () => {
    const result = toInteractions([entry({ inputAction: "review.exclude" })]);
    expect(result.map((i) => i.action)).toEqual(["review.exclude"]);
  });
});

describe("requestWindowEnd", () => {
  const filter = {
    action: "transactions.filter" as const,
    startTime: 100,
    processingStart: 102,
    processingEnd: 110,
    endTime: 130,
    eventTimes: [100],
  };

  it("waits the settle time after the interaction when nothing follows", () => {
    expect(requestWindowEnd(filter, [100], [], 150)).toBe(280);
  });

  it("stops at the next interaction so its requests are not counted here", () => {
    expect(requestWindowEnd(filter, [40, 100, 190, 260], [], 150)).toBe(190);
  });

  it("keeps the settle time when the next interaction starts after it", () => {
    expect(requestWindowEnd(filter, [100, 400], [], 150)).toBe(280);
  });

  it("stops at a press that no interaction has reported yet", () => {
    expect(requestWindowEnd(filter, [100], [210], 150)).toBe(210);
  });

  it("ignores presses that belong to the interaction itself", () => {
    const tap = { ...filter, eventTimes: [100, 125] };
    expect(requestWindowEnd(tap, [100], [100, 125], 150)).toBe(280);
  });

  it("matches own presses within the same 1 ms as the input log", () => {
    const tap = { ...filter, eventTimes: [100, 125.4] };
    expect(requestWindowEnd(tap, [100], [100.6, 125], 150)).toBe(280);
    expect(requestWindowEnd(tap, [100], [127], 150)).toBe(127);
  });

  it("stops at a next press that landed before this interaction finished painting", () => {
    expect(requestWindowEnd(filter, [100], [100, 118], 150)).toBe(118);
  });
});

describe("requestWindowStart", () => {
  const keyup = {
    action: "transactions.search" as const,
    startTime: 140,
    processingStart: 141,
    processingEnd: 150,
    endTime: 160,
    eventTimes: [140],
  };

  it("starts at the press that began the interaction when only a later event was reported", () => {
    expect(requestWindowStart(keyup, 90)).toBe(90);
  });

  it("starts at the interaction when no earlier press is known", () => {
    expect(requestWindowStart(keyup, null)).toBe(140);
  });

  it("never starts after the interaction", () => {
    expect(requestWindowStart(keyup, 150)).toBe(140);
  });
});

describe("an input recorded by the app", () => {
  it("names the interaction over the element under an earlier event", () => {
    const onExclude = { closest: () => ({ getAttribute: () => "review.exclude" }) };
    const base = { interactionId: 1, duration: 16, processingStart: 0, processingEnd: 0 };
    const found = toInteraction([
      { ...base, name: "pointerdown", startTime: 0, target: onExclude },
      { ...base, name: "pointerup", startTime: 400, target: null, inputAction: "review.confirm" },
    ]);
    expect(found?.action).toBe("review.confirm");
    expect(found?.startTime).toBe(400);
  });
});
