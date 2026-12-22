import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { RecurringStream, Snapshot, Transaction } from "../domain.ts";
import { type MoveSources, scheduleMove } from "./schedule-move.ts";
import { scheduleRefresh } from "./schedule-refresh.ts";

const TODAY = "2030-02-01";
const AT = "2030-01-20T00:00:00.000Z";

const txn = (merchant: string, date: string, amountCents: number, over = {}): Transaction => ({
  id: `${merchant}-${date}`,
  accountId: "a1",
  date,
  amountCents,
  merchant,
  rawDescription: merchant.toUpperCase(),
  categoryId: "c1",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

const stream = (id: string, merchant: string, over = {}): RecurringStream => ({
  id,
  merchant,
  cadence: "monthly",
  amountCents: -5_000,
  accountId: "a1",
  categoryId: "c1",
  lastDate: null,
  nextDate: null,
  ...over,
});

const move = (
  transactions: Transaction[],
  decided: [string, "confirmed" | "rejected"][],
  over: Partial<MoveSources> = {},
) =>
  scheduleMove({
    snapshot: {
      asOf: TODAY,
      accounts: [],
      categories: [],
      transactions,
      budget: [],
      recurring: [],
      rules: [],
    } as unknown as Snapshot,
    decisions: decided.map(([streamKey, decision]) => ({ streamKey, decision, decidedAt: AT })),
    streams: [],
    entries: [],
    deleted: [],
    mergedCategories: {},
    carried: null,
    today: TODAY,
    ...over,
  });

const months = (merchant: string, days: string[], cents: number, over = {}) =>
  days.map((d) => txn(merchant, d, cents, over));

describe("scheduleMove", () => {
  it("keeps both names of a renamed merchant", () => {
    const rows = months("Power", ["2029-12-05", "2030-01-05"], -9_000, {
      sourceMerchant: "CITY PWR 001",
    });
    const [entry] = move(rows, [["power|c1", "confirmed"]]).add;
    expect(entry?.payees).toEqual(["Power", "CITY PWR 001"]);
  });

  it("keeps a bill marked by hand from one charge a bill", () => {
    const [entry] = move([txn("Dentist", "2030-01-09", -4_000)], [["dentist|c1", "confirmed"]]).add;
    expect(entry).toMatchObject({ kind: "bill", state: "confirmed", anchor: "2030-02-09" });
  });

  it.each([
    ["quarterly", 3, ["2029-05-10", "2029-08-10", "2029-11-10"]],
    ["yearly", 12, ["2028-03-02", "2029-03-02"]],
  ])("reads a %s bill", (_, interval, days) => {
    const [entry] = move(months("Insurer", days, -40_000), [["insurer|c1", "confirmed"]]).add;
    expect(entry?.cadence).toMatchObject({ every: "month", interval });
    expect(entry?.endsOn).toBeNull();
  });

  it("ends a paycheck from an old job at its last pay date", () => {
    const rows = months("Old Job", ["2028-05-01", "2028-06-01", "2028-07-01"], 200_000);
    const [entry] = move(rows, [["old job|c1", "confirmed"]], {
      streams: [stream("old job|c1", "Old Job", { amountCents: 200_000 })],
    }).add;
    expect(entry).toMatchObject({ kind: "paycheck", endsOn: "2028-07-01" });
  });

  it("follows a category that was merged away", () => {
    const rows = months("Gym", ["2029-12-03", "2030-01-03"], -3_000, { categoryId: "c2" });
    const [entry] = move(rows, [["gym|c1", "confirmed"]], { mergedCategories: { c1: "c2" } }).add;
    expect(entry?.categoryId).toBe("c2");
  });

  it("adds one entry for two streams of one bill, the later decision winning", () => {
    const rows = months("Gym", ["2029-12-03", "2030-01-03"], -3_000);
    const found = move(rows, [], {
      decisions: [
        { streamKey: "s1", decision: "confirmed", decidedAt: AT },
        { streamKey: "gym|c1", decision: "rejected", decidedAt: "2030-01-25T00:00:00.000Z" },
      ],
      streams: [stream("s1", "Gym", { amountCents: -3_000 })],
    });
    expect(found.add.map((e) => e.state)).toEqual(["dismissed"]);
    expect(found.lines.map((l) => l.outcome).sort()).toEqual(["added", "skipped"]);
  });

  it("says why a decision with no stream and no charge is left out", () => {
    const found = move([], [["ghost|c1", "confirmed"]]);
    expect(found.add).toEqual([]);
    expect(found.lines).toMatchObject([
      { merchant: "ghost", old: "confirmed", why: "no charge and no stream" },
    ]);
  });

  it("gives every one of 60 decisions its own entry and line", () => {
    const names = Array.from(
      { length: 60 },
      (_, i) => `Payee ${String.fromCharCode(65 + (i % 26))}x${i}`,
    );
    const rows = names.flatMap((n) => months(n, ["2029-12-05", "2030-01-05"], -2_000));
    const found = move(
      rows,
      names.map((n) => [`${n.toLowerCase()}|c1`, "confirmed"]),
    );
    expect(new Set(found.add.map((e) => e.id)).size).toBe(found.add.length);
    expect(found.lines.length).toBe(60);
    expect(found.add.length).toBe(60);
  });

  const monthsOf = ["2029-11", "2029-12", "2030-01"];
  const charges = (merchant: string, day: string, cents: number, categoryId = "c1") =>
    monthsOf.map((m) =>
      txn(merchant, `${m}-${day}`, cents, { id: `${merchant}${cents}${m}`, categoryId }),
    );
  const summary = (found: ReturnType<typeof move>) =>
    found.add.map((e) => [e.state, e.amountCents]).sort((a, b) => Number(a[1]) - Number(b[1]));
  const at = (streamKey: string, decision: "confirmed" | "rejected", decidedAt = AT) => ({
    streamKey,
    decision,
    decidedAt,
  });

  it("keeps a later decision on another bill from the payee off the first one", () => {
    const rows = [...charges("Apple", "05", -299), ...charges("Apple", "18", -19_900, "c2")];
    const first = move(rows, [["apple|c1", "confirmed"]]);
    const later = move(rows, [], {
      decisions: [at("apple|c2", "rejected", "2030-02-05T00:00:00.000Z")],
      entries: first.add.map((e) => ({ ...e, updatedAt: AT })),
      carried: first.carried,
    });
    expect(later.change).toEqual([]);
    expect(summary(later)).toEqual([["dismissed", -19_900]]);
  });

  it.each(["2030-01-19T00:00:00.000Z", "2030-01-21T00:00:00.000Z"])(
    "keeps a confirmed price off a rejected one beside a suggestion, rejected %s",
    (rejectedAt) => {
      const rows = [...charges("Apple", "05", -299), ...charges("Apple", "18", -9_900, "c2")];
      const suggestion = move(charges("Apple", "05", -299), [["apple|c1", "confirmed"]]).add[0];
      const found = move(rows, [], {
        decisions: [at("apple|c1", "confirmed"), at("apple|c2", "rejected", rejectedAt)],
        entries: [{ ...suggestion!, state: "suggested", updatedAt: AT }],
      });
      expect(found.change.map((c) => [c.entry.state, c.entry.amountCents])).toEqual([
        ["confirmed", -299],
      ]);
      expect(summary(found)).toEqual([["dismissed", -9_900]]);
    },
  );

  it.each(["confirmed", "rejected"] as const)(
    "is not turned into a paycheck by a refund, when %s",
    (decision) => {
      const rows = [...charges("Streamly", "10", -1_500), txn("Streamly", "2030-01-20", 1_500)];
      const [entry] = move(rows, [["streamly|c1", decision]]).add;
      expect(entry).toMatchObject({ amountCents: -1_500 });
      expect(entry?.kind).not.toBe("paycheck");
    },
  );

  it("keeps a biweekly paycheck biweekly after old missed paydays", () => {
    const rows = Array.from({ length: 54 }, (_, i) => i)
      .filter((i) => i !== 5 && i !== 9)
      .map((i) => txn("Acme", addDays("2028-01-07", i * 14), 200_000));
    const [entry] = move(rows, [["acme|c1", "confirmed"]]).add;
    expect(entry?.cadence).toEqual({ every: "week", interval: 2 });
  });

  it("keeps two bills of one payee in two categories apart", () => {
    const rows = [...charges("Geico", "05", -9_000), ...charges("Geico", "18", -11_000, "c3")];
    expect(
      summary(
        move(rows, [
          ["geico|c1", "confirmed"],
          ["geico|c3", "confirmed"],
        ]),
      ),
    ).toEqual([
      ["confirmed", -11_000],
      ["confirmed", -9_000],
    ]);
  });

  it.each(["confirmed", "rejected"] as const)(
    "splits two monthly amounts in one category, when %s",
    (decision) => {
      const rows = [...charges("Telco", "05", -2_000), ...charges("Telco", "18", -20_000)];
      const state = decision === "rejected" ? "dismissed" : decision;
      expect(summary(move(rows, [["telco|c1", decision]]))).toEqual([
        [state, -20_000],
        [state, -2_000],
      ]);
    },
  );

  it("keeps one varying bill whole", () => {
    const rows = monthsOf
      .concat("2029-10")
      .map((m, i) => txn("Water", `${m}-05`, i % 2 ? -9_000 : -12_000));
    expect(move(rows, [["water|c1", "confirmed"]]).add.length).toBe(1);
  });

  it("prices a decision on a split line by the line", () => {
    const rows = charges("Costco", "05", -21_000);
    const found = move(rows, [["costco|c3", "confirmed"]], {
      snapshot: {
        asOf: TODAY,
        accounts: [],
        categories: [],
        transactions: rows.map((t) => ({
          ...t,
          splits: [
            { categoryId: "c1", amountCents: -20_000 },
            { categoryId: "c3", amountCents: -1_000 },
          ],
        })),
        budget: [],
        recurring: [],
        rules: [],
      } as unknown as Snapshot,
    });
    expect(summary(found)).toEqual([["confirmed", -1_000]]);
  });

  it("carries both imported streams of one merchant", () => {
    const rows = [...charges("Hulu", "05", -800), txn("Hulu", "2029-06-01", -9_900)];
    const found = move(rows, [], {
      streams: [
        stream("m1", "Hulu", { amountCents: -800, source: "monarch" }),
        stream("m2", "Hulu", { amountCents: -9_900, source: "monarch", cadence: "annual" }),
      ],
    });
    expect(summary(found)).toEqual([
      ["suggested", -9_900],
      ["suggested", -800],
    ]);
    expect(found.lines.map((l) => l.key).sort()).toEqual(["m1", "m2"]);
  });

  it("takes the price of a hand-marked bill from its stream", () => {
    const rows = [txn("Dentist", "2029-12-09", -45_000), txn("Dentist", "2030-01-20", -2_500)];
    const [entry] = move(rows, [["dentist|c1", "confirmed"]], {
      streams: [stream("dentist|c1", "Dentist", { amountCents: -45_000 })],
    }).add;
    expect(entry?.amountCents).toBe(-45_000);
  });

  it("remembers a rejection of a charge still pending", () => {
    const rows = [txn("Trial", "2030-01-30", -900, { pending: true })];
    expect(summary(move(rows, [["trial|c1", "rejected"]]))).toEqual([["dismissed", -900]]);
  });

  it("lets a carried suggestion go once charges stop", () => {
    const rows = [txn("Gym", "2030-01-03", -3_000)];
    const { add } = move(rows, [], {
      streams: [stream("s1", "Gym", { amountCents: -3_000, source: "monarch" })],
    });
    const snapshot = {
      accounts: [],
      transactions: rows,
      categories: [],
      budget: [],
      recurring: [],
      rules: [],
    } as unknown as Snapshot;
    const refresh = (today: string) => scheduleRefresh({ ...snapshot, asOf: today }, add, today);
    expect(add.length).toBe(1);
    expect(refresh("2030-02-01").remove).toEqual([]);
    expect(refresh("2030-09-01").remove).toEqual([add[0]?.id]);
  });
});
