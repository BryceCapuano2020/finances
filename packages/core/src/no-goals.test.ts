import { describe, expect, it } from "vitest";
import { OBJECT_KINDS } from "./changes/types.ts";
import { deleteItemArgs } from "./commands/settle-items.ts";
import * as core from "./index.ts";

// Goals were scrapped on 2026-12-15. These checks assert their absence.
const mentions = (value: unknown) => /goal/i.test(JSON.stringify(value));

describe("no goals in core", () => {
  it("drops goals from the snapshot", () => {
    expect(Object.keys(core.demoSnapshot())).not.toContain("goals");
  });

  it("exports nothing named for goals", () => {
    expect(Object.keys(core).filter((name) => /goal/i.test(name))).toEqual([]);
  });

  it("has no goal object, command, deletion or rule action", () => {
    expect(Object.keys(core.OBJECTS)).not.toContain("goal");
    expect(OBJECT_KINDS).not.toContain("goal");
    expect(mentions(deleteItemArgs)).toBe(false);
    expect(mentions(core.ruleActionsArgs)).toBe(false);
    expect(mentions(core.saveRuleArgs)).toBe(false);
  });

  it("names telemetry for the Budget room, with no goal action", () => {
    expect(mentions(core.ACTIONS)).toBe(false);
    expect(core.ACTIONS).toContain("budget.set-planned");
    expect(core.ACTIONS).toContain("budget.change-month");
    expect(core.ACTIONS.filter((a) => a.startsWith("plan."))).toEqual([]);
  });
});
