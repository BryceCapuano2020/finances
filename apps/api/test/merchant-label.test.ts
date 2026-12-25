import { describe, expect, it } from "vitest";
import { getSpending } from "../src/mcp/tools/read/spending.ts";
import "./cloudflare-workers.ts";
import { makeTransaction } from "./builders.ts";
import { writeFixture } from "./mcp/write-fixture.ts";
import { testContext } from "./mcp.ts";
import { call } from "./mcp-read.ts";

const row = (id: string, categoryId: string) =>
  makeTransaction({
    id,
    date: "2030-01-05",
    merchant: "Zed",
    categoryId,
    amountCents: -100,
  });

describe("the assistant's merchant page", () => {
  it("names the category of the rows its figures count", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions([row("a", "c2"), row("b", "c2"), row("c", "c1")]);
    for (const id of ["a", "b"]) await f.ledger.setOverride(id, { countAsSpending: false });
    const { ctx } = testContext({ db: f.db, now: new Date("2030-02-01T12:00:00Z") });
    const out = (await call(getSpending, { merchant: "Zed" }, ctx)).data as any;
    expect(out.merchant_page.category_id).toBe("c1");
  });
});
