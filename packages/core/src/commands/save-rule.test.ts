import { describe, expect, it } from "vitest";
import { memoryStore } from "../sync/testkit.ts";
import { saveRule } from "./save-rule.ts";

const stored = {
  id: "r1",
  source: "monarch",
  criteria_json: JSON.stringify({ merchant: { op: "eq", value: "Cafe" } }),
  actions_json: JSON.stringify({ retiredAction: "x1" }),
  position: 0,
};

const edit = (actions: object) => ({
  id: "r1",
  create: false,
  criteria: { merchant: { op: "contains", value: "Cafe" } },
  actions,
  order: ["r1"],
  changes: [],
});

describe("save_rule", () => {
  it("keeps a stored action this version no longer knows when another field is edited", () => {
    const s = memoryStore({ rules: [stored] });
    s.run(saveRule, edit({ hide: true }));
    expect(JSON.parse(String(s.get("rules", { id: "r1" })?.actions_json))).toEqual({
      retiredAction: "x1",
      hide: true,
    });
  });

  it("refuses an action it does not know", () => {
    const s = memoryStore({ rules: [stored] });
    expect(() => s.plan(saveRule, edit({ retiredAction: "x2" }))).toThrow("actions takes");
  });
});
