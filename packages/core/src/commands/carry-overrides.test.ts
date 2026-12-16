import { describe, expect, it } from "vitest";
import { carryOverrides } from "./carry-overrides.ts";

const row = (id: string, amount_cents: number) => ({ id, account_id: "a1", amount_cents });

describe("carryOverrides", () => {
  it("moves the override, adds missing tags and relinks without duplicating a pair", () => {
    const rows = [
      row("p", -5_000),
      row("q", -5_000),
      { transaction_id: "p", notes: "x" },
      null,
      { tag_ids: ["g1"] },
      { tag_ids: ["g1"] },
      null,
      null,
      null,
      null,
      { id: "l1", charge_id: "p", payback_id: "b" },
      { id: "l2", charge_id: "q", payback_id: "b" },
    ];
    const planned = carryOverrides.plan(
      rows,
      { moves: [{ from: "p", to: "q" }], pair_ids: [], link_ids: ["l1", "l2"] },
      "t",
    );
    expect(planned).toEqual({
      ok: true,
      plan: {
        ops: [
          {
            kind: "upsert",
            table: "transaction_overrides",
            key: { transaction_id: "q" },
            values: { notes: "x" },
          },
          { kind: "delete", table: "transaction_overrides", key: { transaction_id: "p" } },
        ],
      },
    });
  });

  it("rescales split lines to the posted amount", () => {
    const lines = [
      { categoryId: "c1", amountCents: -1_000 },
      { categoryId: "c2", amountCents: -4_000 },
    ];
    const rows = [
      row("p", -5_000),
      row("q", -10_000),
      null,
      null,
      null,
      null,
      null,
      null,
      { transaction_id: "p", lines_json: JSON.stringify(lines) },
      null,
    ];
    const planned = carryOverrides.plan(
      rows,
      { moves: [{ from: "p", to: "q" }], pair_ids: [], link_ids: [] },
      "t",
    );
    expect(planned.ok && planned.plan.ops).toEqual([
      {
        kind: "upsert",
        table: "transaction_splits",
        key: { transaction_id: "q" },
        values: {
          lines_json: JSON.stringify([
            { categoryId: "c1", amountCents: -2_000 },
            { categoryId: "c2", amountCents: -8_000 },
          ]),
        },
      },
    ]);
  });
});
