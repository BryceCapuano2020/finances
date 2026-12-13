import { DEMO_TODAY, demoSnapshot, goalProgress } from "@finances/core";
import { describe, expect, test } from "vitest";
import { call } from "./call.ts";

const run = (name: string, args: unknown) => JSON.parse(call(name, JSON.stringify(args)));

describe("core dispatch", () => {
  test("passes positional args to any core export", () => {
    expect(run("core.addDays", ["2030-12-10", 5])).toBe("2030-12-15");
    const snapshot = demoSnapshot();
    const [goal] = snapshot.goals;
    expect(run("core.goalProgress", [goal, snapshot.accounts, DEMO_TODAY])).toEqual(
      JSON.parse(JSON.stringify(goal && goalProgress(goal, snapshot.accounts, DEMO_TODAY))),
    );
  });

  test("reads an exported value with no args", () => {
    expect(run("core.DEMO_TODAY", [])).toBe(DEMO_TODAY);
  });

  test("sends sets as arrays and maps as objects", () => {
    const snapshot = demoSnapshot();
    expect(run("core.unplannedFixedIds", [snapshot, "2030-12"])).toBeInstanceOf(Array);
    const goals = [{ id: "a", accountIds: ["savings"], name: "Trip" }];
    expect(run("core.takenAccounts", [goals, "b"])).toEqual({ savings: "Trip" });
  });

  test.each([
    ["an unknown name", "core.nope", "[]", "Unknown method: core.nope"],
    ["an inherited name", "core.toString", "[]", "Unknown method: core.toString"],
    ["args that are not an array", "core.addDays", "{}", "Args must be a JSON array"],
    ["args for a value", "core.DEMO_TODAY", "[1]", "core.DEMO_TODAY is not a function"],
    ["a function that throws", "core.formatCents", "[1.5]", "Not whole cents: 1.5"],
    [
      "a function result",
      "core.spendLookup",
      JSON.stringify([demoSnapshot(), []]),
      "core.spendLookup returns a function",
    ],
  ])("reports %s as an error", (_, name, args, error) => {
    expect(JSON.parse(call(name, args))).toEqual({ error });
  });

  test("never throws on args that are not JSON", () => {
    expect(JSON.parse(call("core.addDays", "["))).toEqual({ error: expect.any(String) });
  });
});
