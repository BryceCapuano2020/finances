import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-02-01T12:00:00Z") });
});
afterEach(() => vi.useRealTimers());

it.each([
  ["more than two years back", "2027-11-05", ["2027-09-03", "2027-10-03", "2027-11-03"]],
  ["just inside two years", "2028-02-05", ["2027-12-03", "2028-01-03", "2028-02-01"]],
])("counts a payment posted just before a from %s", async (_, from, paid) => {
  const f = await scheduleFixture();
  await f.add(POWER);
  await f.ledger.upsertTransactions(
    paid.map((date) =>
      makeTransaction({
        id: date,
        date,
        amountCents: POWER.amountCents,
        merchant: POWER.name,
        rawDescription: POWER.name,
      }),
    ),
  );
  const { body } = await f.send("GET", `/schedule?from=${from}&to=${from}`);
  expect(body.dues).toMatchObject([{ dueOn: from, status: "paid" }]);
});

it("keeps the rows and edits the same whatever the from", async () => {
  const f = await scheduleFixture();
  await f.add(POWER);
  await f.ledger.upsertTransactions([
    makeTransaction({
      id: "once",
      date: "2028-01-30",
      amountCents: POWER.amountCents,
      merchant: POWER.name,
      rawDescription: POWER.name,
    }),
  ]);
  const screen = await f.send("GET", "/schedule");
  const { body } = await f.send("GET", "/schedule?from=2029-03-01&to=2030-03-01");
  expect([body.rows, body.edits]).toEqual([screen.body.rows, screen.body.edits]);
});
