import { expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const line = (categoryId: string, plannedCents: number) => ({
  month: "2030-11",
  categoryId,
  plannedCents,
  rolloverCents: 0,
});

const setup = async () => {
  const ledger = d1Ledger(testD1());
  await ledger.upsertCategories([
    makeCategory({ id: "c1" }),
    makeCategory({ id: "c2" }),
    makeCategory({ id: "c3" }),
  ]);
  return ledger;
};

const budget = async (ledger: Awaited<ReturnType<typeof setup>>) =>
  (await ledger.snapshot("2030-01-01", "2030-12-31")).budget;

it("replaces only the lines Monarch created", async () => {
  const ledger = await setup();
  await ledger.setBudgetLine("2030-11", "c1", 10_000);
  await ledger.replaceBudget("2030-11", [line("c1", 99_000), line("c2", 20_000)]);
  expect(await budget(ledger)).toEqual([line("c1", 10_000), line("c2", 20_000)]);
  await ledger.replaceBudget("2030-11", [line("c3", 30_000)]);
  expect(await budget(ledger)).toEqual([line("c1", 10_000), line("c3", 30_000)]);
});

it("keeps a Monarch line the owner edited", async () => {
  const ledger = await setup();
  await ledger.replaceBudget("2030-11", [line("c2", 20_000)]);
  await ledger.setBudgetLine("2030-11", "c2", 25_000);
  await ledger.replaceBudget("2030-11", []);
  expect(await budget(ledger)).toEqual([line("c2", 25_000)]);
});
