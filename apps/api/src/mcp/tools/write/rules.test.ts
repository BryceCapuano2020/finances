import { argsSchema } from "@finances/core";
import { expect, it } from "vitest";
import { makeRule } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { writeInput } from "../../shapes.ts";
import { saveRuleTool } from "./rules.ts";

it("publishes the criteria and actions shape in snake_case", () => {
  const schema = argsSchema(writeInput(saveRuleTool.input)) as {
    properties: Record<string, { properties: Record<string, unknown> }>;
  };
  expect(Object.keys(schema.properties.criteria?.properties ?? {})).toEqual([
    "merchant",
    "statement_contains",
    "amount",
    "account_ids",
  ]);
  expect(schema.properties.criteria?.properties.merchant).toMatchObject({
    properties: { op: { enum: ["eq", "contains"] } },
  });
  expect(Object.keys(schema.properties.actions?.properties ?? {})).toContain("set_category_id");
});

it("saves a rule given snake_case or camelCase keys", async () => {
  const f = await writeFixture();
  const snake = await f.call("save_rule", {
    criteria: { statement_contains: "CAFE" },
    actions: { set_category_id: "Household", add_tags: ["Trip"] },
  });
  const camel = await f.call("save_rule", {
    criteria: { statementContains: "BUS" },
    actions: { setCategoryId: "Household" },
  });
  expect(snake.ok && camel.ok).toBe(true);
  const rules = await f.ledger.rules();
  expect(rules.map((r) => r.criteria.statementContains)).toEqual(
    expect.arrayContaining(["CAFE", "BUS"]),
  );
  expect(rules.find((r) => r.criteria.statementContains === "CAFE")?.actions.setCategoryId).toBe(
    "c2",
  );
});

it("saves a new statement rule exactly as asked, without an amount", async () => {
  const f = await writeFixture();
  const outcome = await f.call("save_rule", {
    criteria: { statement_contains: "RILEY CHEN" },
    actions: { set_category_id: "Household" },
  });
  expect(outcome.ok).toBe(true);
  const rule = (await f.ledger.rules()).find((r) => r.criteria.statementContains === "RILEY CHEN");
  expect(rule?.criteria).toEqual({ statementContains: "RILEY CHEN" });
});

it.each([
  ["a blank statement", { statement_contains: "" }],
  ["a blank merchant", { merchant: { op: "contains", value: " " } }],
])("refuses %s and saves nothing", async (_, criteria) => {
  const f = await writeFixture();
  const before = await f.ledger.rules();
  const outcome = await f.call("save_rule", {
    criteria,
    actions: { set_category_id: "Household" },
  });
  expect(outcome).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  expect(await f.ledger.rules()).toEqual(before);
});

it("answers a wrong shape with invalid_input, a fix and an example", async () => {
  const f = await writeFixture();
  const outcome = await f.call("save_rule", {
    criteria: { merchant: "Corner" },
    actions: { set_category_id: "Household" },
  });
  expect(outcome).toMatchObject({
    ok: false,
    error: {
      code: "invalid_input",
      message: "criteria.merchant must be an object",
      example: { criteria: { merchant: { op: "contains" } } },
    },
  });
  if (!outcome.ok) expect(outcome.error.fix).toBeTruthy();
  const empty = await f.call("save_rule", { criteria: {}, actions: { hide: true } });
  expect(empty).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  if (!empty.ok) expect(empty.error.message).toContain("statement_contains");
});

it.each([
  ["link_goal_id", { link_goal_id: "g1" }],
  ["linkGoalId", { linkGoalId: "g1" }],
])("rejects a rule action %s with a clear error and saves nothing", async (_, actions) => {
  const f = await writeFixture();
  const before = await f.ledger.rules();
  const outcome = await f.call("save_rule", { criteria: { statement_contains: "CAFE" }, actions });
  expect(outcome).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  if (!outcome.ok) expect(outcome.error.message).toContain("link_goal_id was removed");
  expect(await f.ledger.rules()).toEqual(before);
});

it("hides a stored goal link from get_reference and accepts the actions it shows", async () => {
  const f = await writeFixture();
  const stored = makeRule({
    id: "r9",
    actions: { setCategoryId: "c1", linkGoalId: "g1" } as never,
  });
  await f.ledger.replaceRules("manual", [stored]);
  const read = await f.call("get_reference", { sections: ["rules"] });
  expect(JSON.stringify(read)).not.toContain("link_goal_id");
  const rule = (
    read.ok
      ? (read.value as unknown as { rules: { id: string; criteria: object; actions: object }[] })
          .rules
      : []
  ).find((r) => r.id === "r9");
  expect(rule?.actions).toEqual({ set_category_id: "c1" });
  const saved = await f.call("save_rule", {
    id: "r9",
    criteria: rule?.criteria,
    actions: rule?.actions,
  });
  expect(saved.ok).toBe(true);
  expect(JSON.stringify((await f.ledger.rules()).find((r) => r.id === "r9")?.actions)).toContain(
    "linkGoalId",
  );
});
