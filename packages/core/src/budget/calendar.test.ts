import { describe, expect, it } from "vitest";
import { category, stream, tx } from "../insights/testkit.ts";
import { yearStrip } from "../period/strip.ts";
import {
  billsLeftCents,
  billsPaid,
  calendarMonth,
  daySpentCents,
  dayTransactions,
  flexibleOnly,
  netCents,
  otherByDay,
  upcomingBillCents,
  withoutBills,
} from "./calendar.ts";
import { income, ledger, spend } from "./fixtures.ts";

const rentStream = stream({
  id: "s-rent",
  merchant: "Landlord",
  cadence: "monthly",
  amountCents: -150000,
  categoryId: "rent",
  lastDate: "2026-11-15",
  nextDate: "2026-12-15",
});

const withStreams = (...recurring: ReturnType<typeof stream>[]) =>
  ledger({ transactions: [], recurring });

const day = (days: ReturnType<typeof calendarMonth>, date: string) =>
  days.find((d) => d.date === date);

describe("calendarMonth", () => {
  const snapshot = ledger({ transactions: [] });

  it("returns full Sunday to Saturday weeks", () => {
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(days).toHaveLength(35);
    expect(days[0]?.date).toBe("2026-11-29");
    expect(days[34]?.date).toBe("2027-01-02");
  });

  it("flags in-month, today and future days", () => {
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(day(days, "2026-11-30")).toMatchObject({ inMonth: false, isFuture: false });
    expect(day(days, "2026-12-10")).toMatchObject({
      inMonth: true,
      isToday: true,
      isFuture: false,
    });
    expect(day(days, "2026-12-11")).toMatchObject({
      inMonth: true,
      isToday: false,
      isFuture: true,
    });
  });

  it("shades every day by fixed log bands", () => {
    const amounts = [1000, 2500, 3000, 10000, 39999, 40000, 150000];
    const transactions = amounts.map((cents, i) => spend(`s${i}`, `2026-12-0${i + 1}`, cents));
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(amounts.map((_, i) => day(days, `2026-12-0${i + 1}`)?.shade)).toEqual([
      1, 2, 2, 3, 3, 4, 4,
    ]);
    expect(day(days, "2026-12-02")?.spentCents).toBe(2500);
    expect(day(days, "2026-12-09")).toMatchObject({ spentCents: 0, shade: 0 });
  });

  it("counts a pending charge in its calendar cell", () => {
    const pending = { ...spend("p", "2026-12-03", 4000), pending: true };
    const days = calendarMonth(ledger({ transactions: [pending] }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-03")).toMatchObject({ spentCents: 4000, shade: 2 });
    expect(dayTransactions(ledger({ transactions: [pending] }), "2026-12-03")).toHaveLength(1);
  });

  it("matches counted spending, with a payback netting on its own day", () => {
    const transactions = [
      spend("dinner", "2026-12-05", 30000),
      tx({ id: "p", date: "2026-12-09", amountCents: 10000, categoryId: "dining" }),
    ];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-05")?.spentCents).toBe(30000);
    expect(day(days, "2026-12-09")?.spentCents).toBe(-10000);
  });

  it("counts paid bills in the cell and keeps their icon", () => {
    const transactions = [spend("rent", "2026-12-01", 150000, "rent")];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-01")).toMatchObject({
      spentCents: 150000,
      shade: 4,
      bills: [{ categoryId: "rent", amountCents: 150000, paid: true }],
    });
  });

  it("ties cell, day list and year strip on every day", () => {
    const transactions = [
      spend("rent", "2026-12-01", 150000, "rent"),
      spend("cafe", "2026-12-01", 3000),
      spend("ins", "2026-12-03", 9000, "insurance"),
      spend("shop", "2026-12-04", 5000),
      tx({ id: "back", date: "2026-12-04", amountCents: 1000, categoryId: "dining" }),
    ];
    const snapshot = ledger({ transactions });
    const cells = calendarMonth(snapshot, "2026-12", "2026-12-10").filter((d) => d.inMonth);
    const strip = new Map(yearStrip(snapshot, 2026, "2026-12-10").map((d) => [d.date, d]));
    for (const cell of cells) {
      const list = dayTransactions(snapshot, cell.date).reduce((sum, t) => sum - t.amountCents, 0);
      expect([cell.spentCents, strip.get(cell.date)?.spentCents]).toEqual([list, list]);
      expect(strip.get(cell.date)?.shade).toBe(cell.shade);
    }
    expect(cells[0]?.spentCents).toBe(153000);
  });

  it("shows stored recurring streams on future days as unpaid", () => {
    const days = calendarMonth(withStreams(rentStream), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-15")?.bills).toEqual([
      { categoryId: "rent", name: "Landlord", amountCents: 150000, paid: false },
    ]);
    expect(day(days, "2026-12-14")?.bills).toEqual([]);
  });

  it("repeats weekly streams through the month and skips past dates", () => {
    const weekly = stream({
      id: "w",
      merchant: "Gym",
      cadence: "weekly",
      amountCents: -2000,
      categoryId: "rent",
      nextDate: "2026-12-03",
    });
    const days = calendarMonth(withStreams(weekly), "2026-12", "2026-12-10");
    const due = days.filter((d) => d.bills.length > 0).map((d) => d.date);
    expect(due).toEqual(["2026-12-17", "2026-12-24", "2026-12-31"]);
  });

  it("ignores inflow streams and streams without a next date", () => {
    const paycheck = stream({ id: "p", amountCents: 250000, nextDate: "2026-12-20" });
    const none = stream({ id: "n", amountCents: -500, nextDate: null });
    const days = calendarMonth(withStreams(paycheck, none), "2026-12", "2026-12-10");
    expect(days.flatMap((d) => d.bills)).toEqual([]);
  });

  it("leaves days outside the month empty", () => {
    const days = calendarMonth(
      ledger({ transactions: [spend("s", "2026-11-30", 5000)], recurring: [rentStream] }),
      "2026-12",
      "2026-12-10",
    );
    expect(day(days, "2026-11-30")).toMatchObject({ spentCents: 0, shade: 0, bills: [] });
  });
});

describe("billsLeftCents", () => {
  const rented = (category: string) =>
    ledger({
      transactions: [
        tx({
          id: "r",
          date: "2026-12-01",
          amountCents: -150000,
          merchant: "Landlord",
          categoryId: category,
        }),
      ],
      recurring: [rentStream],
    });

  it("sums the bills still due, the same figure the projection adds", () => {
    const snapshot = withStreams(rentStream);
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-10")).toBe(150000);
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-16")).toBe(150000);
  });

  it("keeps a monthly bill due after its date until it is paid", () => {
    const early = { ...rentStream, lastDate: "2026-11-01", nextDate: "2026-12-01" };
    expect(billsLeftCents(withStreams(early), "2026-12", "2026-12-13")).toBe(150000);
    const paid = ledger({
      transactions: [
        tx({
          id: "r",
          date: "2026-12-02",
          amountCents: -150000,
          merchant: "Landlord",
          categoryId: "rent",
        }),
      ],
      recurring: [early],
    });
    expect(billsLeftCents(paid, "2026-12", "2026-12-13")).toBe(0);
  });

  it("infers a bill when the stored stream for its category went stale", () => {
    const stale = stream({
      id: "s-old",
      merchant: "Old Landlord",
      cadence: "monthly",
      amountCents: -150000,
      categoryId: "rent",
      lastDate: "2026-01-28",
      nextDate: "2026-12-28",
    });
    const charge = (id: string, date: string) =>
      tx({ id, date, amountCents: -150000, merchant: "Landlord", categoryId: "rent" });
    const snapshot = ledger({
      transactions: [
        charge("a", "2026-09-01"),
        charge("b", "2026-10-01"),
        charge("c", "2026-11-01"),
      ],
      recurring: [stale],
    });
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-13")).toBe(150000);
    expect(billsPaid(snapshot, "2026-12", "2026-12-13")).toMatchObject({ paidCents: 0 });
  });

  it("does not count a bill that was paid and only recategorized", () => {
    const before = billsLeftCents(rented("rent"), "2026-12", "2026-12-10");
    const after = billsLeftCents(rented("dining"), "2026-12", "2026-12-10");
    expect(before).toBe(0);
    expect(after).toBeLessThanOrEqual(before);
  });

  it("does not count a paid planned bill as owed", () => {
    const snapshot = ledger({
      transactions: [spend("g", "2026-12-09", 8700, "rent")],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 10000, rolloverCents: 0 }],
    });
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-10")).toBe(0);
  });

  it("shows the bills due when the month has no plan yet", () => {
    const snapshot = ledger({ transactions: [], recurring: [rentStream] });
    expect(billsLeftCents(snapshot, "2027-01", "2026-12-10")).toBe(150000);
  });

  it("ignores flexible categories", () => {
    const snapshot = ledger({
      transactions: [],
      budget: [{ month: "2026-12", categoryId: "dining", plannedCents: 40000, rolloverCents: 0 }],
    });
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-10")).toBe(0);
  });
});

describe("billsPaid with a plan", () => {
  it("counts the charge, never the plan, for a bill paid under its plan", () => {
    const snapshot = ledger({
      transactions: [spend("g", "2026-12-09", 8700, "rent")],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 10000, rolloverCents: 0 }],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({
      paidCents: 8700,
      totalCents: 8700,
    });
  });

  it("never goes negative when the plan is far under the charges or the bill is due", () => {
    const snapshot = ledger({
      transactions: [spend("g", "2026-12-09", 8700, "rent")],
      recurring: [rentStream],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 25000, rolloverCents: 0 }],
    });
    const { paidCents, totalCents } = billsPaid(snapshot, "2026-12", "2026-12-10");
    expect(paidCents).toBeGreaterThanOrEqual(0);
    expect(totalCents).toBeGreaterThanOrEqual(paidCents);
  });

  it("adds the bills due to the bills paid", () => {
    const snapshot = ledger({
      transactions: [
        tx({
          id: "r",
          date: "2026-12-01",
          amountCents: -150000,
          merchant: "Landlord",
          categoryId: "rent",
        }),
      ],
      recurring: [
        stream({
          id: "s-cover",
          cadence: "quarterly",
          amountCents: -45000,
          categoryId: "insurance",
          nextDate: "2026-12-20",
        }),
        rentStream,
      ],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 150000, rolloverCents: 0 }],
    });
    const paid = billsPaid(snapshot, "2026-12", "2026-12-10");
    expect(paid).toEqual({ paidCents: 150000, totalCents: 195000 });
    expect(paid.totalCents - paid.paidCents).toBe(
      billsLeftCents(snapshot, "2026-12", "2026-12-10"),
    );
  });
});

describe("billsPaid with a zero plan", () => {
  it("counts money paid as paid whatever the plan is", () => {
    const snapshot = ledger({
      transactions: [spend("r", "2026-12-01", 150000, "rent")],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 0, rolloverCents: 0 }],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({
      paidCents: 150000,
      totalCents: 150000,
    });
  });

  it("counts paying past the plan as paid and as part of the total", () => {
    const snapshot = ledger({
      transactions: [spend("r", "2026-12-01", 150000, "rent")],
      budget: [{ month: "2026-12", categoryId: "rent", plannedCents: 100000, rolloverCents: 0 }],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({
      paidCents: 150000,
      totalCents: 150000,
    });
  });
});

describe("unplanned fixed spending", () => {
  it("is not a paid bill when the month has a plan and the category has none", () => {
    const snapshot = ledger({
      transactions: [spend("r", "2026-12-01", 5000, "rent")],
      budget: [{ month: "2026-12", categoryId: "dining", plannedCents: 40000, rolloverCents: 0 }],
    });
    expect(calendarMonth(snapshot, "2026-12", "2026-12-10").flatMap((d) => d.bills)).toEqual([]);
    expect(billsPaid(snapshot, "2026-12", "2026-12-10").paidCents).toBe(0);
  });

  it("stays a paid bill when the month has no plan", () => {
    const snapshot = ledger({ transactions: [spend("r", "2026-12-01", 5000, "rent")] });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10").paidCents).toBe(5000);
  });
});

it("ignores streams that missed two cycles", () => {
  const stale = stream({
    id: "s-old",
    cadence: "monthly",
    amountCents: -230000,
    categoryId: "rent",
    lastDate: "2026-01-15",
    nextDate: "2026-12-20",
  });
  const days = calendarMonth(withStreams(stale), "2026-12", "2026-12-10");
  expect(days.flatMap((d) => d.bills)).toEqual([]);
});

describe("daySpentCents", () => {
  it("is the calendar cell for the same day, net of paybacks", () => {
    const transactions = [
      spend("dinner", "2026-12-05", 30000),
      tx({ id: "p", date: "2026-12-09", amountCents: 10000, categoryId: "dining" }),
    ];
    const snapshot = ledger({ transactions });
    for (const d of calendarMonth(snapshot, "2026-12", "2026-12-10")) {
      if (d.inMonth) expect(daySpentCents(snapshot, d.date)).toBe(d.spentCents);
    }
    expect(daySpentCents(snapshot, "2026-12-09")).toBe(-10000);
  });
});

describe("dayTransactions", () => {
  it("returns counted rows at their own dates", () => {
    const transactions = [
      spend("dinner", "2026-12-05", 30000),
      tx({ id: "p", date: "2026-12-09", amountCents: 10000, categoryId: "dining" }),
      spend("other", "2026-12-06", 1000),
    ];
    const snapshot = ledger({ transactions });
    expect(
      dayTransactions(snapshot, "2026-12-05")
        .map((t) => t.id)
        .sort(),
    ).toEqual(["dinner"]);
    expect(dayTransactions(snapshot, "2026-12-09").map((t) => t.id)).toEqual(["p"]);
  });

  it("is empty for an empty snapshot", () => {
    expect(dayTransactions(ledger({}), "2026-12-05")).toEqual([]);
  });
});

describe("otherByDay", () => {
  const transfer = (id: string, date: string, cents: number, merchant: string) =>
    tx({ id, date, amountCents: cents, categoryId: "moves", merchant });

  it("groups transfers and deposits by day and leaves spending out", () => {
    const transactions = [
      spend("cafe", "2026-12-07", 3000),
      transfer("out", "2026-12-07", -100000, "Transfer to Savings"),
      transfer("in", "2026-12-07", 100000, "Transfer from Checking"),
      income("pay", "2026-12-12", 250000),
      transfer("old", "2026-11-30", -5000, "Transfer to Savings"),
    ];
    const other = otherByDay(ledger({ transactions }), "2026-12");
    expect([...other.keys()]).toEqual(["2026-12-07", "2026-12-12"]);
    expect(other.get("2026-12-07")?.map((t) => t.id)).toEqual(["out", "in"]);
    expect(other.get("2026-12-12")?.map((t) => t.id)).toEqual(["pay"]);
  });

  it("keeps calendar spending totals unchanged", () => {
    const transactions = [
      spend("cafe", "2026-12-07", 3000),
      transfer("out", "2026-12-07", -100000, "Transfer to Savings"),
    ];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-07")?.spentCents).toBe(3000);
  });
});

describe("pending copies in the day list", () => {
  const dup = (over = {}) =>
    tx({ id: "p", date: "2026-12-08", amountCents: -163, categoryId: "dining", ...over });
  const snapshot = ledger({
    transactions: [dup({ pending: true }), dup({ id: "q", date: "2026-12-09" })],
  });

  it("lists a pending row once its posted copy exists", () => {
    expect(dayTransactions(snapshot, "2026-12-08")).toEqual([]);
    expect(dayTransactions(snapshot, "2026-12-09").map((t) => t.id)).toEqual(["q"]);
  });

  it("does not move the dropped pending row into the transfers group", () => {
    expect(otherByDay(snapshot, "2026-12").size).toBe(0);
  });

  it("keeps the day total from counting the charge twice", () => {
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(days.find((d) => d.date === "2026-12-08")?.spentCents).toBe(0);
    expect(days.find((d) => d.date === "2026-12-09")?.spentCents).toBe(163);
  });
});

describe("netCents", () => {
  it("nets a pair to zero", () => {
    const rows = [tx({ id: "o", amountCents: -100000 }), tx({ id: "i", amountCents: 100000 })];
    expect(netCents(rows)).toBe(0);
  });

  it("is positive for an inbound-only day", () => {
    expect(netCents([tx({ id: "i", amountCents: 90000 })])).toBe(90000);
  });

  it("is negative when outflows lead", () => {
    const rows = [tx({ id: "o", amountCents: -30000 }), tx({ id: "i", amountCents: 10000 })];
    expect(netCents(rows)).toBe(-20000);
  });

  it("is zero for no rows", () => {
    expect(netCents([])).toBe(0);
  });
});

describe("withoutBills", () => {
  const transactions = [
    spend("cafe", "2026-12-03", 1200),
    spend("landlord", "2026-12-01", 150000, "rent"),
    spend("annual", "2026-12-02", 9000, "insurance"),
  ];

  it("drops fixed rows and keeps flexible and non monthly ones", () => {
    const rest = withoutBills(ledger({ transactions }));
    expect(rest.transactions.map((t) => t.id)).toEqual(["cafe", "annual"]);
  });
});

describe("flexibleOnly", () => {
  it("drops fixed and non monthly rows and keeps flexible ones", () => {
    const flexible = flexibleOnly(
      ledger({
        transactions: [
          spend("cafe", "2026-12-03", 1200),
          spend("landlord", "2026-12-01", 150000, "rent"),
          spend("annual", "2026-12-02", 9000, "insurance"),
        ],
      }),
    );
    expect(flexible.transactions.map((t) => t.id)).toEqual(["cafe"]);
  });
});

describe("bills are fixed categories and non monthly categories with a stream", () => {
  const insurance = (nextDate: string) =>
    stream({
      id: "s-cover",
      cadence: "quarterly",
      amountCents: -45000,
      categoryId: "insurance",
      lastDate: "2026-09-20",
      nextDate,
    });

  it("counts a non monthly bill that is due as paid, left and on the calendar", () => {
    const snapshot = ledger({
      transactions: [
        spend("landlord", "2026-12-01", 150000, "rent"),
        spend("annual", "2026-12-02", 9000, "dining"),
      ],
      recurring: [insurance("2026-12-20")],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({
      paidCents: 150000,
      totalCents: 195000,
    });
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-10")).toBe(45000);
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(day(days, "2026-12-20")?.bills).toMatchObject([{ categoryId: "insurance" }]);
    expect(upcomingBillCents(snapshot, "2026-12", "2026-12-10").get("2026-12-20")).toBe(45000);
  });

  it("leaves a non monthly category without a stream out", () => {
    const snapshot = ledger({
      transactions: [spend("annual", "2026-12-02", 9000, "insurance")],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({ paidCents: 0, totalCents: 0 });
  });
});

describe("paid bills are the charges", () => {
  it("keeps a refund in the same category from standing in for the payment", () => {
    const snapshot = ledger({
      transactions: [
        spend("landlord", "2026-11-01", 200000, "rent"),
        spend("refund", "2026-11-12", -150000, "rent"),
      ],
    });
    const days = calendarMonth(snapshot, "2026-11", "2026-12-10");
    expect(day(days, "2026-11-01")?.bills).toMatchObject([
      { categoryId: "rent", amountCents: 200000 },
    ]);
    expect(day(days, "2026-11-12")?.bills).toEqual([]);
  });
});

describe("inferred bills", () => {
  const history = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((m, i) =>
    spend(`power-${m}`, `${m}-09`, 9000 + i * 100, "rent"),
  );

  it("projects the next due date and amount of a bill with a steady cadence and no stream", () => {
    const snapshot = ledger({ transactions: history });
    expect(upcomingBillCents(snapshot, "2027-01", "2026-12-10").get("2027-01-09")).toBe(9300);
    expect(billsLeftCents(snapshot, "2027-01", "2026-12-10")).toBe(9300);
  });

  it("needs a steady rhythm", () => {
    const uneven = [
      spend("a", "2026-08-02", 9000, "rent"),
      spend("b", "2026-09-25", 9000, "rent"),
      spend("c", "2026-10-03", 9000, "rent"),
    ];
    const snapshot = ledger({ transactions: uneven });
    expect(billsLeftCents(snapshot, "2027-01", "2026-12-10")).toBe(0);
  });
});

describe("a monthly bill whose price changed", () => {
  const charge = (month: string, cents: number) =>
    tx({
      id: month,
      date: `${month}-30`,
      amountCents: -cents,
      merchant: "Landlord",
      categoryId: "rent",
    });
  const snapshot = ledger({
    transactions: [
      ...["2026-06", "2026-07", "2026-08"].map((m) => charge(m, 230000)),
      ...["2026-09", "2026-10", "2026-11"].map((m) => charge(m, 150000)),
    ],
  });

  it("dates a bill by its recent charges when an early one landed on another day", () => {
    const gym = (id: string, date: string) =>
      tx({ id, date, amountCents: -13000, merchant: "Gym", categoryId: "rent" });
    const joined = ledger({
      transactions: [
        gym("jul", "2026-07-08"),
        gym("aug", "2026-08-27"),
        gym("sep", "2026-09-27"),
        gym("oct", "2026-10-27"),
        gym("nov", "2026-11-27"),
      ],
    });
    expect(upcomingBillCents(joined, "2026-12", "2026-12-14").get("2026-12-27")).toBe(13000);
  });

  it("expects the amount of the last few months", () => {
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-14")).toBe(150000);
  });
});

describe("monthly bills from split and month-end payments", () => {
  const rent = (id: string, date: string, cents: number, merchant = "Landlord") =>
    tx({ id, date, amountCents: -cents, merchant, categoryId: "rent" });
  const stale = stream({
    id: "s-old",
    merchant: "Old Landlord",
    cadence: "monthly",
    amountCents: -90000,
    categoryId: "rent",
    lastDate: "2026-03-31",
    nextDate: "2026-04-30",
  });
  const history = [
    rent("jul", "2026-07-31", 120000),
    rent("aug-a", "2026-08-30", 70000),
    rent("aug-b", "2026-08-31", 50000, "Second Payee"),
    rent("sep-a", "2026-09-30", 60000),
    rent("sep-b", "2026-09-30", 60000),
    rent("oct", "2026-10-31", 120000),
    rent("oct-fee", "2026-10-12", 1500, "Late Fee"),
    rent("nov", "2026-11-30", 120000),
  ];
  const snapshotWith = (...extra: ReturnType<typeof rent>[]) =>
    ledger({ transactions: [...history, ...extra], recurring: [stale] });

  it("keeps the bill in bills left near the month end", () => {
    expect(billsLeftCents(snapshotWith(), "2026-12", "2026-12-14")).toBe(120000);
  });

  it("includes the bill in the bills paid total", () => {
    expect(billsPaid(snapshotWith(), "2026-12", "2026-12-14")).toEqual({
      paidCents: 0,
      totalCents: 120000,
    });
  });

  it("projects the bill on the last day of short and long months", () => {
    expect(upcomingBillCents(snapshotWith(), "2026-12", "2026-12-14")).toEqual(
      new Map([["2026-12-31", 120000]]),
    );
    expect(upcomingBillCents(snapshotWith(), "2027-02", "2026-12-14").get("2027-02-28")).toBe(
      120000,
    );
  });

  it("counts as paid once this month's payment posts", () => {
    const snapshot = snapshotWith(rent("dec", "2026-12-31", 120000));
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-31")).toBe(0);
    expect(billsPaid(snapshot, "2026-12", "2026-12-31")).toEqual({
      paidCents: 120000,
      totalCents: 120000,
    });
  });

  it("counts a split month as one payment", () => {
    const snapshot = snapshotWith(
      rent("dec-a", "2026-12-30", 60000),
      rent("dec-b", "2026-12-30", 60000),
    );
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-31")).toBe(0);
  });

  it("keeps a half payment due", () => {
    const snapshot = snapshotWith(rent("dec-a", "2026-12-30", 60000));
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-31")).toBe(120000);
  });

  it("does not count a small fee alone as paying the bill", () => {
    const snapshot = snapshotWith(rent("dec-fee", "2026-12-05", 1500, "Late Fee"));
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-14")).toBe(120000);
  });

  it("leaves a weekly bill on the per-charge path", () => {
    const gym = category({ id: "gym", variability: "fixed" });
    const weekly = ["2026-11-23", "2026-11-30", "2026-12-07"].map((date) =>
      tx({ id: `gym-${date}`, date, amountCents: -5000, categoryId: "gym" }),
    );
    const snapshot = ledger({ categories: [gym], transactions: weekly });
    expect(upcomingBillCents(snapshot, "2026-12", "2026-12-10")).toEqual(
      new Map([
        ["2026-12-14", 5000],
        ["2026-12-21", 5000],
        ["2026-12-28", 5000],
      ]),
    );
  });
});

describe("billsPaid", () => {
  it("adds paid bills to the ones still due", () => {
    const snapshot = ledger({
      transactions: [spend("landlord", "2026-12-01", 150000, "rent")],
      recurring: [
        stream({
          id: "s-net",
          cadence: "monthly",
          amountCents: -6000,
          categoryId: "rent",
          lastDate: "2026-11-20",
          nextDate: "2026-12-20",
        }),
      ],
    });
    expect(billsPaid(snapshot, "2026-12", "2026-12-10")).toEqual({
      paidCents: 150000,
      totalCents: 156000,
    });
  });

  it("is zero without bills", () => {
    expect(billsPaid(ledger({}), "2026-12", "2026-12-10")).toEqual({ paidCents: 0, totalCents: 0 });
  });
});

describe("upcomingBillCents", () => {
  it("lists amounts by due date after today", () => {
    expect(upcomingBillCents(withStreams(rentStream), "2026-12", "2026-12-10")).toEqual(
      new Map([["2026-12-15", 150000]]),
    );
  });
});

describe("a bill paid on its due date", () => {
  const due = stream({
    id: "s-net",
    merchant: "Fastnet Broadband",
    cadence: "monthly",
    amountCents: -6000,
    categoryId: "rent",
    lastDate: "2026-11-03",
    nextDate: "2026-12-03",
  });
  const charge = (date: string, cents: number, merchant: string, categoryId = "rent") =>
    tx({ id: `${date}-${cents}`, date, amountCents: -cents, merchant, categoryId });
  const owed = (...transactions: ReturnType<typeof tx>[]) =>
    billsLeftCents(ledger({ transactions, recurring: [due] }), "2026-12", "2026-12-15");

  it.each([
    ["the stream's merchant", charge("2026-12-03", 6000, "Fastnet Broadband"), 0],
    ["a bank merchant name", charge("2026-12-03", 6000, "FASTNET BB 800-555"), 0],
    ["a price change", charge("2026-12-03", 7500, "FASTNET BB 800-555"), 0],
    ["another bill in the category", charge("2026-12-01", 150000, "Landlord"), 6000],
    ["a small fee", charge("2026-12-03", 900, "FASTNET BB"), 6000],
    ["another category", charge("2026-12-03", 6000, "FASTNET BB", "dining"), 6000],
  ])("with %s", (_, payment, left) => {
    expect(owed(payment)).toBe(left);
  });

  it("counts a payment in the days before a due date early in the month", () => {
    const first = { ...due, lastDate: "2026-11-01", nextDate: "2026-12-01" };
    const snapshot = ledger({
      transactions: [charge("2026-11-29", 6000, "FASTNET BB")],
      recurring: [first],
    });
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-15")).toBe(0);
  });

  it("counts an inferred bill paid a few days before a due date on the 1st", () => {
    const history = ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-11-29"].map(
      (date) => charge(date, 6000, "Fastnet"),
    );
    expect(billsLeftCents(ledger({ transactions: history }), "2026-12", "2026-12-15")).toBe(0);
  });
});
