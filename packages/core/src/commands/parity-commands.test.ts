import { expect, it } from "vitest";
import { reorderRules } from "./reorder-rules.ts";
import { saveSavedFilter } from "./save-filter.ts";
import { updateAccount } from "./save-items.ts";
import { setPlan } from "./set-plan.ts";

it("moves only the rules whose position changes", () => {
  const plan = reorderRules.plan(
    [{ position: 0 }, { position: 2 }, { position: 1 }],
    { order: ["a", "c", "b"] },
    "t",
  );
  expect(plan).toEqual({
    ok: true,
    plan: {
      ops: [
        { kind: "update", table: "rules", key: { id: "c" }, values: { position: 1 } },
        { kind: "update", table: "rules", key: { id: "b" }, values: { position: 2 } },
      ],
    },
  });
  expect(reorderRules.plan([{ position: 0 }, null], { order: ["a", "x"] }, "t")).toMatchObject({
    ok: false,
    code: "not_found",
  });
});

it("stores a saved filter query in camel case and keeps the old one on a rename", () => {
  const made = saveSavedFilter.plan(
    [null],
    { id: "f", create: true, name: " Big ", query: { category_ids: ["c1"], min_cents: 500 } },
    "t",
  );
  expect(made).toMatchObject({
    ok: true,
    plan: {
      ops: [
        {
          values: { name: "Big", query_json: '{"categoryIds":["c1"],"minCents":500}' },
        },
      ],
    },
  });
  const renamed = saveSavedFilter.plan(
    [{ name: "Big", query_json: "{}" }],
    { id: "f", create: false, name: "Large" },
    "t",
  );
  expect(renamed).toMatchObject({ ok: true, plan: { ops: [{ values: { query_json: "{}" } }] } });
  expect(saveSavedFilter.plan([null], { id: "f", create: true, name: "x" }, "t")).toMatchObject({
    ok: false,
    code: "invalid_input",
  });
});

it("combines a rename with keeping an account by its statement", () => {
  const plan = updateAccount.plan(
    [{ id: "a1", source: "plaid" }],
    { account: "a1", name: "Bills", source: "manual", feed_ended: true },
    "t",
  );
  expect(plan).toMatchObject({
    ok: true,
    plan: { ops: [{ values: { user_name: "Bills", source: "manual" } }] },
  });
  expect(
    updateAccount.plan([{ id: "a1", source: "plaid" }], { account: "a1", source: "manual" }, "t"),
  ).toMatchObject({ ok: false, code: "invalid_input" });
});

it("replaces the off-plan categories and checks they exist", () => {
  const settings = { off_category_ids_json: '["x"]', sinking_funds_json: "[]" };
  const plan = setPlan.plan(
    [{ id: "c1" }, settings],
    { month: "2030-01", off_category_ids: ["c1"] },
    "t",
  );
  expect(plan).toMatchObject({
    ok: true,
    plan: { ops: [{ values: { off_category_ids_json: '["c1"]' } }] },
  });
  expect(
    setPlan.plan([null, settings], { month: "2030-01", off_category_ids: ["gone"] }, "t"),
  ).toMatchObject({ ok: false, code: "not_found", details: { categories: ["gone"] } });
});

it("closes an imported account only once something has replaced part of it", () => {
  const imported = { id: "a1", source: "monarch" };
  const close = (rows: (Record<string, string> | null)[]) =>
    updateAccount.plan(rows, { account: "a1", closed: true, on: "2030-02-01" }, "t");
  expect(close([imported, { id: "a2", part_of: "a1" }])).toMatchObject({ ok: true });
  expect(close([imported, null])).toMatchObject({ code: "invalid_input" });
});
