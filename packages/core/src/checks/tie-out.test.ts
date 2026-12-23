import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { type BalanceCheckInput, tieOutOutcome } from "./tie-out.ts";

type Day = [balance: number, posted: number, pending?: number];

const START = "2030-03-01";

const check = (days: Day[], over: Partial<BalanceCheckInput> = {}) => {
  const today = addDays(START, days.length - 1);
  return tieOutOutcome({
    today,
    type: "cash",
    movedOn: null,
    feed: { live: true, error: false, unlisted: false, syncedOn: today },
    snapshots: days.map(([balanceCents, postedCents, pendingCents = 0], i) => ({
      date: addDays(START, i),
      balanceCents,
      postedCents,
      pendingCents,
    })),
    ...over,
  });
};

const same = (n: number, day: Day): Day[] => Array.from({ length: n }, () => day);
const clean = same(8, [100_000, -5_000]);

const running = (days: Day[]) => days.map((_, i) => check(days.slice(0, i + 1)));

describe("balance tie-out", () => {
  it.each<[string, Day[]]>([
    [
      "three days of clean syncs",
      [
        [1000, 0],
        [700, -300],
        [700, -300],
      ],
    ],
    ["a posted row that moves the balance", [...clean, ...same(6, [99_100, -5_900])]],
    [
      "a card payment that left checking days before the card shows it",
      [...clean, ...same(3, [130_000, -5_000]), ...same(6, [130_000, 25_000])],
    ],
    [
      "a card row that arrives days before the balance moves",
      [...clean, ...same(4, [100_000, 25_000]), ...same(6, [130_000, 25_000])],
    ],
    [
      "a pending charge that posts with another amount, balance without pending",
      [...clean, ...same(5, [100_000, -5_000, -2_000]), ...same(6, [97_600, -7_400])],
    ],
    [
      "a pending charge that posts with another amount, balance with pending",
      [...clean, ...same(5, [98_000, -5_000, -2_000]), ...same(6, [97_600, -7_400])],
    ],
    [
      "a pending charge that is released",
      [...clean, ...same(5, [98_000, -5_000, -2_000]), ...same(6, [100_000, -5_000])],
    ],
    ["a bank that did not refresh", same(20, [100_000, -5_000])],
    [
      "a credit card with a negative balance",
      [...same(8, [-40_000, -40_000]), ...same(6, [-45_000, -45_000])],
    ],
    [
      "a window that starts on a day the balance lagged",
      [[90_000, -5_000], ...same(14, [100_000, -5_000])],
    ],
  ])("stays quiet for %s", (_, days) => {
    expect(running(days)).not.toContain("differs");
  });

  it("stays quiet as the window start slides over a lag", () => {
    const days = [...same(12, [100_000, -5_000]), ...same(1, [95_000, -5_000])];
    expect(running([...days, ...same(45, [95_000, -10_000])])).not.toContain("differs");
  });

  it("reports a missing row once it has lasted, and keeps reporting it", () => {
    const outcomes = running([...clean, ...same(10, [97_000, -5_000])]);
    expect(outcomes.indexOf("differs")).toBe(clean.length + 4);
    expect(outcomes.slice(clean.length + 4).every((o) => o === "differs")).toBe(true);
    expect(outcomes.slice(clean.length, clean.length + 4)).not.toContain("ties");
  });

  it("reports a double row", () => {
    expect(running([...clean, ...same(10, [100_000, -8_000])]).at(-1)).toBe("differs");
  });

  it("ties again when the missing row arrives", () => {
    const days = [...clean, ...same(10, [97_000, -5_000]), ...same(6, [97_000, -8_000])];
    expect(running(days).at(-1)).toBe("ties");
  });

  it.each<[string, Day[], Partial<BalanceCheckInput>]>([
    ["an account linked today", [[100_000, 0]], {}],
    [
      "a loan, which accrues without rows",
      [...clean, ...same(6, [120_000, -5_000])],
      { type: "loan" },
    ],
    ["an investment account", [...clean, ...same(6, [120_000, -5_000])], { type: "investment" }],
    ["the history backfill of a new account", [[100_000, 0], ...same(3, [100_000, -90_000])], {}],
  ])("skips %s", (_, days, over) => {
    expect(check(days, over)).toBe("skipped");
  });

  it("starts over after rows move between accounts", () => {
    const merged = [...clean, ...same(20, [100_000, -35_000])];
    const movedOn = addDays(START, clean.length);
    expect(merged.map((_, i) => check(merged.slice(0, i + 1), { movedOn }))).not.toContain(
      "differs",
    );
    expect(check(merged)).toBe("differs");
  });

  const off = [...clean, ...same(10, [97_000, -5_000])];
  const today = addDays(START, off.length - 1);
  const feed = { live: true, error: false, unlisted: false, syncedOn: today };

  it.each<[string, Partial<BalanceCheckInput>]>([
    ["a bank that needs a sign-in", { feed: { ...feed, error: true } }],
    ["a paused bank", { feed: { ...feed, live: false } }],
    ["an account the bank stopped listing", { feed: { ...feed, unlisted: true } }],
    ["a bank not synced for days", { feed: { ...feed, syncedOn: addDays(today, -4) } }],
    ["a bank never synced", { feed: { ...feed, syncedOn: null } }],
    ["no snapshot for days", { today: addDays(today, 4) }],
  ])("calls %s stale, never a mismatch", (_, over) => {
    expect(check(off, over)).toBe("stale");
  });
});
