import { describe, expect, it } from "vitest";
import { memoryStore } from "../sync/testkit.ts";
import { moveAccountRefs } from "./move-account-refs.ts";

const json = (accountIds: string[]) => JSON.stringify({ text: "grocer", accountIds });

const seed = () =>
  memoryStore({
    rules: [{ id: "r1", criteria_json: json(["monarch:chk", "monarch:other"]), position: 0 }],
    saved_filters: [{ id: "f1", name: "Joint", query_json: json(["monarch:chk", "plaid:chk"]) }],
  });

const input = {
  moves: [{ from: "monarch:chk", to: "plaid:chk" }],
  rule_ids: ["r1"],
  filter_ids: ["f1"],
};

describe("move_account_refs", () => {
  it("points rules and saved filters at the new account", () => {
    const store = seed();
    store.run(moveAccountRefs, input);
    expect(store.get("rules", { id: "r1" })).toEqual({
      id: "r1",
      criteria_json: json(["plaid:chk", "monarch:other"]),
      position: 0,
    });
    expect(store.get("saved_filters", { id: "f1" })).toEqual({
      id: "f1",
      name: "Joint",
      query_json: json(["plaid:chk"]),
    });
  });

  it("moves an account a saved filter leaves out", () => {
    const except = (ids: string[]) => JSON.stringify({ exceptAccountIds: ids });
    const store = memoryStore({
      saved_filters: [{ id: "f1", name: "Rest", query_json: except(["monarch:chk"]) }],
    });
    store.run(moveAccountRefs, { ...input, rule_ids: [] });
    expect(store.get("saved_filters", { id: "f1" })?.query_json).toBe(except(["plaid:chk"]));
  });

  it("plans nothing the second time, or for a row that is gone", () => {
    const store = seed();
    store.run(moveAccountRefs, input);
    expect(store.plan(moveAccountRefs, input)).toEqual([]);
    expect(store.plan(moveAccountRefs, { ...input, rule_ids: ["no"], filter_ids: [] })).toEqual([]);
  });
});

describe("move_account_refs on the schedule", () => {
  it("moves only an entry still in the old account", () => {
    const store = memoryStore({
      schedule_entries: [
        { id: "e1", account_id: "monarch:chk" },
        { id: "e2", account_id: "plaid:other" },
      ],
    });
    store.run(moveAccountRefs, {
      moves: input.moves,
      rule_ids: [],
      filter_ids: [],
      schedule_ids: ["e1", "e2"],
    });
    expect(store.get("schedule_entries", { id: "e1" })?.account_id).toBe("plaid:chk");
    expect(store.get("schedule_entries", { id: "e2" })?.account_id).toBe("plaid:other");
  });
});
