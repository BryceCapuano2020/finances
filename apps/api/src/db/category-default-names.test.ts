import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const ledger = d1Ledger(testD1());
  await ledger.upsertCategories([makeCategory({ name: "Paychecks" })]);
  return ledger;
};

const read = async (ledger: ReturnType<typeof d1Ledger>) =>
  (await ledger.snapshot("2026-01-01", "2026-12-31")).categories;

describe("category default names", () => {
  it("has none until a category is renamed", async () => {
    const found = (await read(await setup())).find((c) => c.id === "c1");
    expect(found?.defaultName).toBeUndefined();
  });

  it("keeps the first name through renames by hand and by sync", async () => {
    const ledger = await setup();
    await ledger.updateCategory("c1", { name: "Salary" });
    await ledger.upsertCategories([makeCategory({ name: "Wages" })]);
    const found = (await read(ledger)).find((c) => c.id === "c1");
    expect(found).toMatchObject({ name: "Wages", defaultName: "Paychecks" });
  });
});
