let stubScript = #"""
(() => {
  const snapshot = {
    asOf: "2030-01-15",
    accounts: [
      {
        id: "a1",
        source: "manual",
        externalId: "x1",
        name: "Checking",
        institution: "Sample Bank",
        type: "cash",
        subtype: "checking",
        balanceCents: 250000,
        updatedAt: "2030-01-15T00:00:00Z",
      },
      {
        id: "a2",
        source: "manual",
        externalId: "x2",
        name: "Card",
        institution: "Sample Bank",
        type: "credit",
        subtype: "credit card",
        balanceCents: -40000,
        updatedAt: "2030-01-15T00:00:00Z",
        mask: "0000",
        hidden: false,
      },
    ],
    categories: [
      {
        id: "c1",
        name: "Groceries",
        group: "Food",
        kind: "expense",
        variability: "flexible",
        rollover: false,
        emoji: "",
        disabled: false,
      },
      {
        id: "c2",
        name: "Pay",
        group: "Income",
        kind: "income",
        variability: null,
        rollover: false,
        emoji: "",
        disabled: false,
      },
    ],
    transactions: [
      {
        id: "t1",
        accountId: "a2",
        date: "2030-01-10",
        amountCents: -4500,
        merchant: "Market",
        rawDescription: "MARKET 1",
        categoryId: "c1",
        notes: "",
        pending: false,
        reviewed: true,
      },
      {
        id: "t2",
        accountId: "a2",
        date: "2030-01-12",
        amountCents: -1250,
        merchant: "Cafe",
        rawDescription: "CAFE 2",
        categoryId: null,
        tagIds: ["g1"],
        notes: "",
        pending: false,
        reviewed: false,
      },
    ],
    budget: [{ month: "2030-01", categoryId: "c1", plannedCents: 30000, rolloverCents: 0 }],
    recurring: [
      {
        id: "r1",
        merchant: "Gym",
        cadence: "monthly",
        amountCents: -3000,
        accountId: null,
        categoryId: null,
        lastDate: "2030-01-01",
        nextDate: null,
      },
    ],
    goals: [
      {
        id: "g1",
        name: "Trip",
        targetCents: 100000,
        currentCents: 20000,
        monthlyPlannedCents: 5000,
      },
    ],
    rules: [
      {
        id: "u1",
        criteria: { merchant: { op: "contains", value: "Cafe" } },
        actions: { setCategoryId: "c1" },
      },
    ],
    holdings: [
      { accountId: "a1", symbol: "SPY", quantity: 1.5, valueCents: 75000, costBasisCents: null },
    ],
    tags: [{ id: "g1", name: "Work" }],
  };

  const monthOf = (date) => date.slice(0, 7);
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const dollars = (cents) =>
    `${cents < 0 ? "-" : ""}$${Math.round(Math.abs(cents) / 100).toLocaleString("en-US")}`;

  const day = (iso) => new Date(`${iso}T00:00:00Z`);
  const iso = (date) => date.toISOString().slice(0, 10);
  const addDays = (date, n) => iso(new Date(day(date).getTime() + n * 86400000));
  const addMonths = (month, n) => {
    const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  };
  const monthEnd = (month) => addDays(`${addMonths(month, 1)}-01`, -1);
  const periodOf = (kind, date) => {
    if (kind === "day") return { kind, start: date, end: date };
    if (kind === "week") {
      const start = addDays(date, -((day(date).getUTCDay() + 6) % 7));
      return { kind, start, end: addDays(start, 6) };
    }
    if (kind === "month") return { kind, start: `${monthOf(date)}-01`, end: monthEnd(monthOf(date)) };
    return { kind, start: `${date.slice(0, 4)}-01-01`, end: `${date.slice(0, 4)}-12-31` };
  };
  const shiftPeriod = (p, steps) => {
    if (p.kind === "day") return periodOf("day", addDays(p.start, steps));
    if (p.kind === "week") return periodOf("week", addDays(p.start, steps * 7));
    if (p.kind === "month") return periodOf("month", `${addMonths(monthOf(p.start), steps)}-01`);
    return periodOf("year", `${Number(p.start.slice(0, 4)) + steps}-01-01`);
  };
  const periodLimits = (s, today) => {
    const earliest = s.transactions.map((t) => t.date).sort()[0] ?? today;
    return { first: `${monthOf(earliest)}-01`, last: monthEnd(addMonths(monthOf(today), 1)) };
  };
  const within = (p, l) => p.end >= l.first && p.start <= l.last;
  const exports = {
    periodOf,
    shiftPeriod,
    periodLimits,
    clampPeriod: (p, l) =>
      p.end < l.first ? periodOf(p.kind, l.first) : p.start > l.last ? periodOf(p.kind, l.last) : p,
    stepAllowed: (p, steps, l) => within(shiftPeriod(p, steps), l),
  };

  const methods = {
    version: () => ({ version: "stub" }),
    today: ({ timeZone }) => ({
      today: new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()),
    }),
    demo: () => ({ snapshot, today: "2030-01-15" }),
    rooms: ({ snapshot: s, today }) => ({
      spending: {
        spentCents: s.transactions
          .filter((t) => t.amountCents < 0 && monthOf(t.date) === monthOf(today))
          .reduce((sum, t) => sum - t.amountCents, 0),
        heat: [0, 1, 4],
      },
      review: { count: s.transactions.filter((t) => !t.reviewed).length, doneFraction: 0.5 },
      plan: { flexLeftCents: 24500, usedFraction: 0.25 },
      wealth: { netWorthCents: s.accounts.reduce((sum, a) => sum + a.balanceCents, 0) },
    }),
    format: ({ cents, style }) => {
      if (style === "dollars") return { text: dollars(cents) };
      if (style === "cents") return { text: usd.format(cents / 100) };
      if (style === "signed") return { text: `${cents > 0 ? "+" : ""}${dollars(cents)}` };
      throw new Error(`Unknown style: ${style}`);
    },
    core: ({ fn, args }) => {
      if (!exports[fn]) throw new Error(`Unknown export: ${fn}`);
      return { result: exports[fn](...args) };
    },
  };

  globalThis.Finances = {
    call(method, input) {
      const run = methods[method];
      if (!run) return JSON.stringify({ error: `Unknown method: ${method}` });
      try {
        return JSON.stringify(run(JSON.parse(input)));
      } catch (e) {
        return JSON.stringify({ error: String(e?.message ?? e) });
      }
    },
  };
})();
"""#
