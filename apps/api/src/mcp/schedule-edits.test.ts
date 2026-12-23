import { describe, expect, it } from "vitest";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

describe("get_schedule edits", () => {
  it("offers no rename for payments filed as a transfer, as the screen does", async () => {
    const f = await scheduleFixture();
    await f.add(POWER);
    await f.ledger.upsertCategories([
      makeCategory({ id: "moves", name: "Moves", kind: "transfer" }),
    ]);
    await f.ledger.upsertTransactions(
      ["2029-12-05", "2030-01-05"].map((date) =>
        makeTransaction({
          id: `m${date}`,
          date,
          amountCents: POWER.amountCents,
          merchant: "Harbor Vault",
          rawDescription: "HARBOR VAULT",
          categoryId: "moves",
        }),
      ),
    );
    const screen = await f.send("GET", "/schedule");
    const out = await f.call("get_schedule", {});
    const offered = (out as any).value?.data?.edits ?? (out as any).value?.edits;
    expect(offered.map((e: { reason: string }) => e.reason)).toEqual(
      screen.body.edits.map((e: { reason: string }) => e.reason),
    );
  });
});
