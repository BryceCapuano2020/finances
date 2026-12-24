import { billCardRows, monthEnd, type Snapshot } from "@finances/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";
import { runSync } from "../sync.ts";

const TODAY = "2030-02-01";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) });
});
afterEach(() => vi.useRealTimers());

const rows = (charges: [string, number][]) =>
  charges.map(([date, amountCents]) =>
    makeTransaction({
      id: `p${date}`,
      date,
      amountCents,
      merchant: POWER.name,
      rawDescription: POWER.name,
      categoryId: "power",
    }),
  );

const household = async (charges: [string, number][], stored: boolean) => {
  const f = await scheduleFixture();
  await f.ledger.upsertCategories([
    makeCategory({ id: "power", name: "Power", variability: "fixed" }),
  ]);
  if (stored) {
    vi.setSystemTime(new Date("2029-08-01T12:00:00Z"));
    await f.add({ ...POWER, categoryId: "power", anchor: "2029-08-05" });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  }
  await f.ledger.upsertTransactions(rows(charges));
  if (!stored) await runSync(f.ledger, [], TODAY, () => `${TODAY}T12:00:00Z`);
  return f;
};

const bothSay = async (f: Awaited<ReturnType<typeof household>>, month = "2029-10") => {
  const snapshot = (await f.send("GET", "/snapshot?from=2028-03-01&to=2030-02-01"))
    .body as unknown as Snapshot;
  const budget = billCardRows(snapshot, month, TODAY).map((r) => ({
    on: r.dueDate,
    paid: r.paidCents !== null,
    expected: r.expectedCents,
    covered: r.coveredCents,
  }));
  const out = await f.call("get_schedule", { from: `${month}-01`, to: monthEnd(month) });
  const answer = (out as any).value?.data ?? (out as any).value;
  const tool = answer.dues.map((d: any) => ({
    on: d.due_on,
    paid: d.status === "paid",
    expected: d.expected_cents,
    covered: d.paid_cents,
  }));
  return { budget, tool, answer };
};

const full = POWER.amountCents;
const MISSED: [string, number][] = [
  ["2029-08-05", full],
  ["2029-09-05", full],
  ["2029-11-05", full],
  ["2029-12-05", full],
  ["2030-01-05", full],
];

it("says of a saved bill missed in a past month what Budget says", async () => {
  const { budget, tool, answer } = await bothSay(await household(MISSED, true));
  expect(budget).toMatchObject([{ on: "2029-10-05", paid: false }]);
  expect(tool).toEqual(budget);
  expect(answer.dues[0].status).toBe("unpaid");
  expect(answer.entries).toMatchObject([{ status: "unpaid", next_due: null }]);
});

it("says of a suggested bill in a month before its first date what Budget says", async () => {
  const { budget, tool } = await bothSay(await household(MISSED, false));
  expect(budget).toEqual([]);
  expect(tool).toEqual(budget);
});

it("keeps a month a suggested bill missed after it was suggested", async () => {
  vi.setSystemTime(new Date("2029-11-20T12:00:00Z"));
  const f = await household([], false);
  await f.ledger.upsertTransactions(
    rows([...MISSED.slice(0, 2), ["2029-10-05", full], MISSED[2]!]),
  );
  await runSync(f.ledger, [], "2029-11-20", () => "2029-11-20T12:00:00Z");
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  await f.ledger.upsertTransactions(rows([["2030-01-05", full]]));
  const { budget, tool, answer } = await bothSay(f, "2029-12");
  expect(budget).toMatchObject([{ on: "2029-12-05", paid: false }]);
  expect(tool).toEqual(budget);
  expect(answer.entries).toMatchObject([{ state: "suggested", status: "unpaid" }]);
});

it("shows a part paid month as unpaid once a later date is paid", async () => {
  const charges: [string, number][] = [...MISSED, ["2029-10-05", -3_000]];
  const { budget, tool, answer } = await bothSay(await household(charges, true));
  expect(budget).toMatchObject([{ paid: false, covered: 3_000 }]);
  expect(tool).toEqual(budget);
  expect(answer.dues[0].status).toBe("unpaid");
});

it("keeps the month of a bill that has since gone quiet", async () => {
  const { budget, tool, answer } = await bothSay(await household(MISSED.slice(0, 2), true));
  expect(budget).toMatchObject([{ on: "2029-10-05", paid: false }]);
  expect(tool).toEqual(budget);
  expect(answer.entries).toMatchObject([{ status: "late", next_due: "2029-10-05" }]);
});

it("lists no dates without a range", async () => {
  const f = await household(MISSED, true);
  const out = await f.call("get_schedule", {});
  expect(((out as any).value?.data ?? (out as any).value).dues).toEqual([]);
});
