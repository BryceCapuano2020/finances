import { expect, it } from "vitest";
import { keepByStatement } from "./keep-by-statement.ts";

const plan = (source: string | null, feed_ended = true) =>
  keepByStatement.plan(
    source ? [{ id: "a1", source }] : [null],
    { account: "a1", feed_ended },
    "t",
  );

it("switches a fed account to manual", () => {
  expect(plan("monarch")).toEqual({
    ok: true,
    plan: {
      ops: [{ kind: "update", table: "accounts", key: { id: "a1" }, values: { source: "manual" } }],
    },
  });
});

it("does nothing for a manual account and refuses a live feed or a missing account", () => {
  expect(plan("manual")).toEqual({ ok: true, plan: { ops: [] } });
  expect(plan("plaid", false)).toMatchObject({ ok: false, code: "invalid_input" });
  expect(plan(null)).toMatchObject({ ok: false, code: "not_found" });
});
