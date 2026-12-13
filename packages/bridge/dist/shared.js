"use strict";
(() => {
  // src/input.ts
  var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
  var parseInput = (json) => {
    const value = JSON.parse(json);
    if (!isObject(value)) throw new Error("Input must be a JSON object");
    return value;
  };
  var text = (input, key2) => {
    const value = input[key2];
    if (typeof value !== "string") throw new Error(`${key2} must be a string`);
    return value;
  };
  var num = (input, key2) => {
    const value = input[key2];
    if (typeof value !== "number") throw new Error(`${key2} must be a number`);
    return value;
  };
  var object = (input, key2) => {
    const value = input[key2];
    if (!isObject(value)) throw new Error(`${key2} must be an object`);
    return value;
  };
  var isoDate = (input, key2) => {
    const value = text(input, key2);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${key2} must be YYYY-MM-DD`);
    return value;
  };

  // ../core/src/dates.ts
  var DAY_MS = 864e5;
  var toMs = (date) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  var fromMs = (ms) => Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10);
  var todayIso = (now = /* @__PURE__ */ new Date(), timeZone = "UTC") => new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
  var monthOf = (date) => date.slice(0, 7);
  var addDays = (date, days) => fromMs(toMs(date) + days * DAY_MS);
  var daysBetween = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS);
  var addMonths = (month, count) => {
    const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
    return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
  };
  var monthEnd = (month) => addDays(`${addMonths(month, 1)}-01`, -1);

  // ../core/src/categorize/category-kind.ts
  var isTransfer = (category2) => category2?.kind === "transfer";
  var isExpense = (category2) => category2?.kind === "expense";

  // ../core/src/flows/pairs.ts
  var MAX_GAP_DAYS = 5;
  var CLOSE_GAP_DAYS = 2;
  var FAR_GAP_PENALTY = 3;
  var NO_TRANSFER_KIND_PENALTY = 3;
  var NOT_CREDIT_PENALTY = 2;
  var TRANSFER_PROVIDER = /^TRANSFER_(IN|OUT)_ACCOUNT_TRANSFER$|^LOAN_PAYMENTS_CREDIT_CARD_PAYMENT$/;
  var compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  var pairGapDays = (out, into) => Math.abs(daysBetween(out.date, into.date));
  var score = (out, into, categories, accounts) => {
    const gap = pairGapDays(out, into);
    const marked = [out, into].some((t) => isTransfer(categories.get(t.categoryId ?? "")));
    const credit = accounts.get(into.accountId)?.type === "credit";
    return gap + (gap > CLOSE_GAP_DAYS ? FAR_GAP_PENALTY : 0) + (marked ? 0 : NO_TRANSFER_KIND_PENALTY) + (credit ? 0 : NOT_CREDIT_PENALTY);
  };
  var hasTransferSignal = (out, into, categories, accounts, ownNames) => [out, into].some(
    (t) => isTransfer(categories.get(t.categoryId ?? "")) || TRANSFER_PROVIDER.test(t.providerCategory ?? "") || t.counterparty !== void 0 && ownNames.has(t.counterparty.toLowerCase()) && t.counterparty.toLowerCase() !== accounts.get(t.accountId)?.name.toLowerCase()
  );
  var candidates = (snapshot, free) => {
    const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
    const accounts = new Map(snapshot.accounts.map((a) => [a.id, a]));
    const ownNames = new Set(snapshot.accounts.map((a) => a.name.toLowerCase()));
    const rejected = new Set(snapshot.rejectedPairIds ?? []);
    const outflows = free.filter((t) => t.amountCents < 0);
    const inflows = free.filter((t) => t.amountCents > 0);
    return outflows.flatMap(
      (out) => inflows.filter(
        (into) => into.amountCents === -out.amountCents && into.accountId !== out.accountId && pairGapDays(out, into) <= MAX_GAP_DAYS && !rejected.has(pairId(out, into)) && hasTransferSignal(out, into, categories, accounts, ownNames)
      ).map((into) => ({ out, into, score: score(out, into, categories, accounts) }))
    );
  };
  var pairId = (out, into) => `pair:${out.id}:${into.id}`;
  var byScoreThenIds = (a, b) => a.score - b.score || compare(a.out.id, b.out.id) || compare(a.into.id, b.into.id);
  var findTransferPairs = (snapshot) => {
    const confirmed = (snapshot.transferPairs ?? []).filter((p) => p.confirmed);
    const taken = new Set(confirmed.flatMap((p) => [p.outId, p.inId]));
    const free = snapshot.transactions.filter((t) => !t.pending && !taken.has(t.id));
    const auto = [];
    for (const { out, into } of candidates(snapshot, free).sort(byScoreThenIds)) {
      if (taken.has(out.id) || taken.has(into.id)) continue;
      taken.add(out.id);
      taken.add(into.id);
      auto.push({ id: pairId(out, into), outId: out.id, inId: into.id, confirmed: false });
    }
    return [...confirmed, ...auto];
  };

  // ../core/src/flows/net.ts
  var AUTO_PAIR_DAYS = 3;
  var pairedIds = (snapshot) => {
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
    const ids = /* @__PURE__ */ new Set();
    for (const pair of findTransferPairs(snapshot)) {
      const out = byId.get(pair.outId);
      const into = byId.get(pair.inId);
      if (!out || !into) continue;
      if (pair.confirmed || pairGapDays(out, into) <= AUTO_PAIR_DAYS) {
        ids.add(pair.outId);
        ids.add(pair.inId);
      }
    }
    return ids;
  };
  var foldPaybacks = (snapshot, transactions) => {
    const byId = new Map(transactions.map((t) => [t.id, t]));
    const returned = /* @__PURE__ */ new Map();
    const folded = /* @__PURE__ */ new Set();
    for (const link of (snapshot.paybackLinks ?? []).filter((l) => l.confirmed)) {
      const charge = byId.get(link.chargeId);
      const payback = byId.get(link.paybackId);
      if (!charge || !payback) continue;
      returned.set(
        charge.id,
        Math.min(Math.abs(charge.amountCents), (returned.get(charge.id) ?? 0) + payback.amountCents)
      );
      folded.add(payback.id);
    }
    return transactions.filter((t) => !folded.has(t.id)).map(
      (t) => returned.has(t.id) ? { ...t, amountCents: t.amountCents + (returned.get(t.id) ?? 0) } : t
    );
  };
  var netTransactions = (snapshot) => {
    const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
    const paired = pairedIds(snapshot);
    const kept = snapshot.transactions.filter(
      (t) => !paired.has(t.id) && t.countAsSpending !== false && !isTransfer(categories.get(t.categoryId ?? ""))
    );
    return foldPaybacks(snapshot, kept);
  };

  // ../core/src/flows/pending.ts
  var MAX_GAP_DAYS2 = 1;
  var matches = (pending, posted) => !posted.pending && posted.accountId === pending.accountId && posted.amountCents === pending.amountCents && Math.abs(daysBetween(pending.date, posted.date)) <= MAX_GAP_DAYS2;
  var withoutPostedPending = (rows) => {
    const free = rows.filter((t) => !t.pending);
    return rows.filter((t) => {
      if (!t.pending) return true;
      const at = free.findIndex((p) => matches(t, p));
      if (at < 0) return true;
      free.splice(at, 1);
      return false;
    });
  };

  // ../core/src/flows/counted.ts
  var PERSON_TRANSFER = /^TRANSFER_(IN|OUT)_/;
  var OWN_MONEY = /_ACCOUNT_TRANSFER$|_WITHDRAWAL$/;
  var isPersonTransfer = (t) => PERSON_TRANSFER.test(t.providerCategory ?? "") && !OWN_MONEY.test(t.providerCategory ?? "");
  var countedTransactions = (snapshot, withPending = false) => withoutPostedPending(netTransactions(snapshot)).filter(
    (t) => (withPending || !t.pending) && !isPersonTransfer(t)
  );

  // ../core/src/budget/paybacks.ts
  var LOOK_BACK_DAYS = 30;
  var byDate = (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  var paybackTargets = (transactions) => {
    const expenses = transactions.filter((t) => t.amountCents < 0);
    const room = new Map(expenses.map((t) => [t.id, -t.amountCents]));
    const targets = /* @__PURE__ */ new Map();
    for (const credit of transactions.filter((t) => t.amountCents > 0).sort(byDate)) {
      const earliest = addDays(credit.date, -LOOK_BACK_DAYS);
      const target = expenses.filter(
        (e) => e.categoryId === credit.categoryId && e.date <= credit.date && e.date >= earliest && (room.get(e.id) ?? 0) >= credit.amountCents
      ).sort(byDate).at(-1);
      if (!target) continue;
      room.set(target.id, (room.get(target.id) ?? 0) - credit.amountCents);
      targets.set(credit.id, target.id);
    }
    return targets;
  };
  var linkPaybacks = (transactions) => {
    const targets = paybackTargets(transactions);
    const dates = new Map(transactions.map((t) => [t.id, t.date]));
    return transactions.map((t) => {
      const date = dates.get(targets.get(t.id) ?? "");
      return date ? { ...t, date } : t;
    });
  };

  // ../core/src/budget/spend.ts
  var idsOfKind = (snapshot, kind) => new Set(snapshot.categories.filter((c) => c.kind === kind).map((c) => c.id));
  var expenseTransactions = (snapshot, withPending = false) => {
    const ids = idsOfKind(snapshot, "expense");
    const known = new Set(snapshot.categories.map((c) => c.id));
    return countedTransactions(snapshot, withPending).filter(
      (t) => t.categoryId === null || !known.has(t.categoryId) ? true : ids.has(t.categoryId)
    );
  };
  var spentCents = (transactions) => 0 - transactions.reduce((total, t) => total + t.amountCents, 0);
  var inMonth = (transactions, month) => transactions.filter((t) => monthOf(t.date) === month);
  var countedIn = (expenses, month) => {
    return inMonth(linkPaybacks(expenses), month).filter((t) => t.countAsSpending !== false);
  };
  var countedSpending = (snapshot, month, withPending = false) => countedIn(expenseTransactions(snapshot, withPending), month);

  // ../core/src/budget/stats.ts
  var median = (values) => {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const upper = sorted[mid] ?? 0;
    return sorted.length % 2 === 1 ? upper : Math.round((upper + (sorted[mid - 1] ?? 0)) / 2);
  };

  // ../core/src/budget/compare-pace.ts
  var curveOf = (buckets2) => {
    let running = 0;
    return [
      0,
      ...buckets2.map((cents) => {
        running += cents;
        return running;
      })
    ];
  };
  var spendLookup = (snapshot, months) => {
    const expenses = expenseTransactions(snapshot, true);
    const byDate2 = /* @__PURE__ */ new Map();
    for (const month of new Set(months)) {
      for (const t of countedIn(expenses, month)) {
        byDate2.set(t.date, (byDate2.get(t.date) ?? 0) - t.amountCents);
      }
    }
    return (date) => byDate2.get(date) ?? 0;
  };
  var coversFrom = (snapshot, start, windowStart2) => {
    const first = snapshot.transactions.map((t) => t.date).sort()[0];
    if (first === void 0) return false;
    const from = windowStart2 ? [windowStart2, `${monthOf(first)}-01`].sort()[1] : first;
    return start >= (from ?? first);
  };
  var finish = (current, reference, xLabels, referenceLabel, referenceComplete) => {
    const spentCents2 = current.at(-1) ?? 0;
    const referenceToDateCents = reference[current.length - 1] ?? 0;
    return {
      current,
      reference,
      spentCents: spentCents2,
      referenceToDateCents,
      referenceTotalCents: reference.at(-1) ?? 0,
      deltaCents: spentCents2 - referenceToDateCents,
      xLabels,
      referenceLabel,
      referenceComplete
    };
  };

  // ../core/src/period/period.ts
  var DAYS_IN_WEEK = 7;
  var sinceMonday = (date) => ((/* @__PURE__ */ new Date(`${date}T00:00:00Z`)).getUTCDay() + 6) % DAYS_IN_WEEK;
  var periodOf = (kind, date) => {
    if (kind === "day") return { kind, start: date, end: date };
    if (kind === "week") {
      const start = addDays(date, -sinceMonday(date));
      return { kind, start, end: addDays(start, DAYS_IN_WEEK - 1) };
    }
    if (kind === "month") {
      const month = monthOf(date);
      return { kind, start: `${month}-01`, end: monthEnd(month) };
    }
    const year = date.slice(0, 4);
    return { kind, start: `${year}-01-01`, end: `${year}-12-31` };
  };
  var shiftPeriod = (period, steps) => {
    const { kind, start } = period;
    if (kind === "day") return periodOf(kind, addDays(start, steps));
    if (kind === "week") return periodOf(kind, addDays(start, steps * DAYS_IN_WEEK));
    if (kind === "month") return periodOf(kind, `${addMonths(monthOf(start), steps)}-01`);
    return periodOf(kind, `${Number(start.slice(0, 4)) + steps}-01-01`);
  };

  // ../core/src/period/spend.ts
  var monthsOf = (period) => {
    const months = [];
    for (let m = monthOf(period.start); m <= monthOf(period.end); m = addMonths(m, 1)) months.push(m);
    return months;
  };
  var spendByDate = (snapshot, periods) => spendLookup(snapshot, periods.flatMap(monthsOf));
  var daysOf = (period) => {
    const days = [];
    for (let d = period.start; d <= period.end; d = addDays(d, 1)) days.push(d);
    return days;
  };

  // ../core/src/period/compare.ts
  var USUAL_COUNT = { day: 8, week: 8, month: 6, year: 3 };
  var DAYS_IN_WEEK2 = 7;
  var DAYS_IN_YEAR_OF_WEEKS = 364;
  var WEEKS_IN_YEAR = 52;
  var X_LABELS = {
    day: "weekday",
    week: "weekday",
    month: "dayOfMonth",
    year: "month"
  };
  var buckets = (period) => {
    if (period.kind !== "year") return daysOf(period).map((d) => ({ start: d, end: d }));
    const year = period.start.slice(0, 4);
    return Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
      return { start: `${month}-01`, end: monthEnd(month) };
    });
  };
  var curve = (period, spend, through) => curveOf(
    buckets(period).filter((b) => b.start <= through).map(
      (b) => daysOf({ ...period, start: b.start, end: b.end }).reduce((s, d) => s + spend(d), 0)
    )
  );
  var lastYearOf = (period) => {
    if (period.kind === "day") return shiftPeriod(period, -DAYS_IN_YEAR_OF_WEEKS);
    if (period.kind === "week") return shiftPeriod(period, -WEEKS_IN_YEAR);
    return shiftPeriod(period, period.kind === "month" ? -12 : -1);
  };
  var earlier = (period, count) => shiftPeriod(period, period.kind === "day" ? -count * DAYS_IN_WEEK2 : -count);
  var referencesFor = (snapshot, period, to, today, windowStart2) => {
    const finished = (p) => p.end <= today && coversFrom(snapshot, p.start, windowStart2);
    if (to === "usual") {
      const periods = Array.from(
        { length: USUAL_COUNT[period.kind] },
        (_, i) => earlier(period, i + 1)
      ).filter(finished);
      return { periods, complete: periods.length > 0 };
    }
    const reference = to === "previous" ? shiftPeriod(period, -1) : lastYearOf(period);
    return { periods: [reference], complete: finished(reference) };
  };
  var fitTo = (curve2, length) => Array.from(
    { length },
    (_, i) => i === length - 1 ? curve2.at(-1) ?? 0 : curve2[Math.min(i, curve2.length - 1)] ?? 0
  );
  var medianCurve = (curves, length) => curves.length === 0 ? [] : Array.from({ length }, (_, i) => median(curves.map((c) => fitTo(c, length)[i] ?? 0)));
  var comparePeriod = (snapshot, period, today, to, windowStart2) => {
    const { periods, complete } = referencesFor(snapshot, period, to, today, windowStart2);
    const spend = spendByDate(snapshot, [period, ...periods]);
    const current = curve(period, spend, today);
    const length = buckets(period).length + 1;
    const curves = periods.map((p) => curve(p, spend, p.end));
    const reference = to === "usual" ? medianCurve(curves, length) : fitTo(curves[0] ?? [], length);
    const first = periods[0];
    const label = to === "usual" || !first ? { kind: "usual", period: null } : { kind: period.kind, period: first.start };
    return finish(current, reference, X_LABELS[period.kind], label, complete);
  };

  // ../core/src/budget/for-month.ts
  var key = (categoryId, month) => `${categoryId}:${month}`;
  var sumBy = (entries) => {
    const totals = /* @__PURE__ */ new Map();
    for (const [k, cents] of entries) totals.set(k, (totals.get(k) ?? 0) + cents);
    return totals;
  };
  var earliestLines = (lines) => {
    const earliest = /* @__PURE__ */ new Map();
    for (const l of lines) {
      const current = earliest.get(l.categoryId);
      if (!current || l.month < current.month) earliest.set(l.categoryId, l);
    }
    return earliest;
  };
  var budgetFor = (snapshot, month) => {
    const rolling = new Set(snapshot.categories.filter((c) => c.rollover).map((c) => c.id));
    const first = earliestLines(snapshot.budget);
    const planned2 = sumBy(snapshot.budget.map((l) => [key(l.categoryId, l.month), l.plannedCents]));
    const spentByMonth = /* @__PURE__ */ new Map();
    const spentIn2 = (categoryId, m) => {
      let byCategory = spentByMonth.get(m);
      if (!byCategory) {
        byCategory = /* @__PURE__ */ new Map();
        for (const t of countedSpending(snapshot, m))
          byCategory.set(
            t.categoryId ?? "",
            (byCategory.get(t.categoryId ?? "") ?? 0) - t.amountCents
          );
        spentByMonth.set(m, byCategory);
      }
      return byCategory.get(categoryId) ?? 0;
    };
    const firstCoveredMonth = snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? "";
    const planAtOrBefore = (categoryId, m) => {
      let latest;
      for (const l of snapshot.budget)
        if (l.categoryId === categoryId && l.month <= m && (!latest || l.month > latest.month))
          latest = l;
      return latest?.plannedCents ?? 0;
    };
    const capDebt = (categoryId, m, carried) => Math.max(carried, -planAtOrBefore(categoryId, m));
    const rolloverInto = (categoryId) => {
      const opening = first.get(categoryId);
      if (!opening || month < opening.month) return 0;
      let carried = capDebt(categoryId, opening.month, opening.rolloverCents);
      const start = opening.month > firstCoveredMonth ? opening.month : firstCoveredMonth;
      const openMonth = monthOf(snapshot.asOf);
      for (let m = start; m < month && m < openMonth; m = addMonths(m, 1)) {
        carried += (planned2.get(key(categoryId, m)) ?? 0) - spentIn2(categoryId, m);
        carried = capDebt(categoryId, addMonths(m, 1), carried);
      }
      return carried;
    };
    const off = new Set(snapshot.budgetSettings?.offCategoryIds);
    return snapshot.budget.filter((l) => l.month === month && !off.has(l.categoryId)).map((l) => ({
      ...l,
      rolloverCents: rolling.has(l.categoryId) ? rolloverInto(l.categoryId) : 0
    }));
  };

  // ../core/src/budget/calendar.ts
  var SHADE_FLOORS = [1, 2500, 1e4, 4e4];
  var shadeOf = (cents) => SHADE_FLOORS.filter((floor) => cents >= floor).length;

  // ../core/src/budget/hero.ts
  var BREAKDOWN_SIZE = 5;
  var dayOf = (date) => Number(date.slice(8, 10));
  var clampToMonth = (today, month) => {
    if (monthOf(today) > month) return monthEnd(month);
    if (monthOf(today) < month) return `${month}-01`;
    return today;
  };
  var spentIn = (counted, categoryId) => spentCents(counted.filter((t) => t.categoryId === categoryId));
  var breakdownOf = (counted, categories) => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const totals = /* @__PURE__ */ new Map();
    for (const t of counted) {
      const id = t.categoryId ?? "";
      totals.set(id, (totals.get(id) ?? 0) + -t.amountCents);
    }
    const ranked2 = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const slice = ([id, cents]) => ({
      categoryId: id,
      name: byId.get(id)?.name ?? "Uncategorized",
      group: byId.get(id)?.group ?? "",
      cents
    });
    const top = ranked2.slice(0, BREAKDOWN_SIZE).map(slice);
    const inside = ranked2.slice(BREAKDOWN_SIZE).map(slice);
    const rest = inside.reduce((total, s) => total + s.cents, 0);
    const other = { categoryId: null, name: "Other", group: "Other", cents: rest, inside };
    return ranked2.length > BREAKDOWN_SIZE ? [...top, other] : top;
  };
  var flexBudget = (snapshot, month) => {
    const flexible = new Set(
      snapshot.categories.filter((c) => c.variability === "flexible").map((c) => c.id)
    );
    const lines = budgetFor(snapshot, month).filter((l) => flexible.has(l.categoryId));
    const counted = countedIn(expenseTransactions(snapshot, true), month);
    const budget = lines.reduce((sum3, l) => sum3 + l.plannedCents + l.rolloverCents, 0);
    const spent = lines.reduce((sum3, l) => sum3 + spentIn(counted, l.categoryId), 0);
    return {
      leftCents: budget - spent,
      usedFraction: budget <= 0 ? 0 : Math.min(1, Math.max(0, spent / budget))
    };
  };
  var heroFigures = (snapshot, month, today) => {
    const past = monthOf(today) > month;
    const day = clampToMonth(today, month);
    const usual = comparePeriod(snapshot, periodOf("month", day), day, "usual");
    const counted = countedIn(expenseTransactions(snapshot, true), month);
    const spent = spentCents(counted);
    const usualTotalCents = usual.referenceTotalCents;
    const usualToDate = past ? usualTotalCents : usual.referenceToDateCents;
    const length = dayOf(monthEnd(month));
    const daysLeft = past ? 0 : length - (monthOf(today) < month ? 0 : dayOf(today));
    const ahead = Math.max(0, usualTotalCents - usualToDate);
    return {
      spentCents: spent,
      usualToDateCents: usualToDate,
      usualTotalCents,
      deltaCents: spent - usualToDate,
      flexLeftCents: flexBudget(snapshot, month).leftCents,
      daysLeft,
      projectedCents: past ? spent : spent + ahead,
      breakdown: breakdownOf(counted, snapshot.categories)
    };
  };

  // ../core/src/flows/refunds.ts
  var bigRefunds = (snapshot, month) => {
    const expenseIds = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
    const rows = countedTransactions(snapshot).filter(
      (t) => monthOf(t.date) === month && t.categoryId !== null && expenseIds.has(t.categoryId)
    );
    const outflows = /* @__PURE__ */ new Map();
    for (const t of rows) {
      if (t.amountCents < 0) {
        outflows.set(t.categoryId ?? "", (outflows.get(t.categoryId ?? "") ?? 0) - t.amountCents);
      }
    }
    return rows.filter(
      (t) => t.amountCents > 0 && t.countAsSpending === void 0 && t.amountCents > (outflows.get(t.categoryId ?? "") ?? 0)
    ).map((t) => t.id);
  };

  // ../core/src/demo/today.ts
  var DEMO_TODAY = "2030-12-10";

  // ../core/src/demo/accounts.ts
  var MASKS = {
    checking: "1001",
    savings: "1002",
    card1: "2001",
    card2: "2002",
    card3: "2003",
    brokerage: "3001",
    ira: "3002",
    auto: "4001"
  };
  var account = (id, name, type, balance) => ({
    id,
    source: id === "brokerage" ? "snaptrade" : id.startsWith("monarch:") ? "monarch" : "plaid",
    externalId: id,
    name,
    institution: type === "investment" ? "Example Brokerage" : type === "credit" ? "Example Card Co" : "Example Bank",
    ...MASKS[id] ? { mask: MASKS[id] } : {},
    type,
    subtype: "",
    balanceCents: balance * 100,
    updatedAt: `${DEMO_TODAY}T08:00:00Z`
  });
  var demoAccounts = () => [
    account("checking", "Checking", "cash", 14800),
    account("savings", "Savings", "cash", 42e3),
    account("card1", "Card 1", "credit", -1840),
    account("card2", "Card 2", "credit", -620),
    account("card3", "Card 3", "credit", 45),
    account("brokerage", "Brokerage", "investment", 61400),
    account("ira", "Roth IRA", "investment", 58200),
    { ...account("auto", "Auto loan", "loan", -6200), updatedAt: "2030-12-02T08:00:00Z" },
    { ...account("monarch:history-1", "Monarch history", "cash", 5e3), closedOn: "2030-01-01" }
  ];

  // ../core/src/demo/budget.ts
  var planned = {
    rent: 2e3,
    utilities: 100,
    internet: 55,
    gym: 130,
    streaming: 16,
    groceries: 450,
    restaurants: 580,
    coffee: 15,
    shopping: 350,
    transit: 100,
    insurance: 150,
    travel: 200
  };
  var demoBudget = () => Object.entries(planned).map(([categoryId, dollars]) => ({
    month: "2030-12",
    categoryId,
    plannedCents: dollars * 100,
    rolloverCents: categoryId === "groceries" ? 4e3 : 0
  }));

  // ../core/src/demo/categories.ts
  var category = (id, name, group, kind, variability, rollover = false) => ({ id, name, group, kind, variability, rollover, emoji: "", disabled: false });
  var demoCategories = () => [
    category("paycheck", "Paychecks", "Income", "income", null),
    category("rent", "Rent", "Housing", "expense", "fixed"),
    category("utilities", "Gas & electric", "Housing", "expense", "fixed"),
    category("internet", "Internet", "Housing", "expense", "fixed"),
    category("gym", "Gym", "Health", "expense", "fixed"),
    category("streaming", "Streaming", "Entertainment", "expense", "fixed"),
    category("groceries", "Groceries", "Food", "expense", "flexible", true),
    category("restaurants", "Restaurants", "Food", "expense", "flexible"),
    category("coffee", "Coffee shops", "Food", "expense", "flexible"),
    category("shopping", "Shopping", "Lifestyle", "expense", "flexible"),
    category("transit", "Public transit", "Transport", "expense", "flexible"),
    category("pets", "Pets", "Lifestyle", "expense", "flexible"),
    category("insurance", "Insurance", "Transport", "expense", "non_monthly"),
    category("travel", "Travel", "Lifestyle", "expense", "non_monthly"),
    category("transfer", "Transfer", "Transfers", "transfer", null),
    category("security-deposit", "Security deposit", "Transfers", "transfer", null)
  ];

  // ../core/src/demo/goals.ts
  var demoGoals = () => [
    {
      id: "g1",
      name: "Emergency fund",
      targetCents: 24e5,
      currentCents: 168e4,
      monthlyPlannedCents: 1e5
    },
    {
      id: "g2",
      name: "Trip fund",
      targetCents: 4e5,
      currentCents: 11e4,
      monthlyPlannedCents: 3e4
    },
    {
      id: "g3",
      name: "Down payment",
      targetCents: 6e6,
      currentCents: 195e4,
      monthlyPlannedCents: 15e4
    },
    {
      id: "g4",
      name: "New laptop",
      targetCents: 3e5,
      currentCents: 0,
      monthlyPlannedCents: 0,
      accountIds: ["savings"]
    }
  ];

  // ../core/src/demo/recurring.ts
  var demoRecurring = () => [
    ["rent", "Maple Property Mgmt", "monthly", 2e5, "2031-01-01"],
    ["gym", "Ironworks Gym", "monthly", 12995, "2030-12-15"],
    ["internet", "Fastlane Internet", "monthly", 5500, "2030-12-19"],
    ["streaming", "StreamBox", "monthly", 1599, "2030-12-22"],
    ["insurance", "Shield Insurance", "quarterly", 45e3, "2030-12-20"]
  ].map(([categoryId, merchant, cadence, amountCents, nextDate]) => ({
    id: `r-${categoryId}`,
    merchant: String(merchant),
    cadence,
    amountCents: -Number(amountCents),
    accountId: null,
    categoryId: String(categoryId),
    lastDate: categoryId === "gym" ? "2030-12-03" : null,
    nextDate: categoryId === "gym" ? "2031-01-03" : String(nextDate)
  }));

  // ../core/src/demo/rules.ts
  var demoRules = () => [
    {
      id: "rule1",
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "groceries" }
    },
    {
      id: "rule1b",
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "groceries" }
    },
    {
      id: "rule2",
      criteria: { merchant: { op: "contains", value: "Coffee" } },
      actions: { setCategoryId: "coffee" }
    },
    {
      id: "rule3",
      criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
      actions: { setCategoryId: "gym" }
    },
    {
      id: "rule3b",
      criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
      actions: { setCategoryId: "shopping", addTags: ["work"] }
    },
    {
      id: "rule6",
      criteria: { merchant: { op: "eq", value: "Sam Rivera" }, accountIds: ["checking"] },
      actions: { paybackCategoryId: "restaurants" }
    },
    {
      id: "rule5",
      criteria: { merchant: { op: "eq", value: "Old Cafe" } },
      actions: { setCategoryId: "coffee" }
    },
    {
      id: "rule6b",
      criteria: { merchant: { op: "contains", value: "Bookshop" } },
      actions: { setCategoryId: "shopping", hide: true }
    }
  ];

  // ../core/src/demo/transactions.ts
  var DEMO_HISTORY_DAYS = 365;
  var demoTransactions = () => {
    const list = [];
    let seed = 7;
    const rand = (min, max) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return min + seed % (max - min + 1);
    };
    const add = (date, accountId, merchant, categoryId, cents) => {
      const age = daysBetween(date, DEMO_TODAY);
      list.push({
        id: `t${list.length}`,
        accountId,
        date,
        amountCents: cents,
        merchant,
        rawDescription: merchant.toUpperCase(),
        categoryId,
        notes: "",
        pending: age === 0,
        reviewed: age > 6
      });
    };
    for (let i = DEMO_HISTORY_DAYS; i >= 0; i--) {
      const date = addDays(DEMO_TODAY, -i);
      const day = Number(date.slice(8));
      const month = date.slice(0, 7);
      if (day === 1) add(date, "checking", "Maple Property Mgmt", "rent", -2e5);
      if (day === 7) {
        add(date, "checking", "Transfer to Savings", "transfer", -1e5);
        add(date, "savings", "Transfer from Checking", "transfer", 1e5);
      }
      if (day === 9) add(date, "checking", "City Power & Gas", "utilities", -rand(7e3, 11e3));
      if (day === 14) add(date, "checking", "Fastlane Internet", "internet", -5500);
      if (day === 15) add(date, "card1", "Ironworks Gym", "gym", -12995);
      if (day === 22) add(date, "card1", "StreamBox", "streaming", -1599);
      if (day === 20 && Number(month.slice(5)) % 3 === 0)
        add(date, "checking", "Shield Insurance", "insurance", -45e3);
      if (day === 12 && month.endsWith("-07")) add(date, "card2", "Skyway Air", "travel", -62e3);
      if (i >= 8 && (i - 8) % 14 === 0)
        add(date, "checking", "Northwind Payroll", "paycheck", 32e4);
      if (i % 4 === 0) add(date, "card1", "Corner Market", "groceries", -rand(3500, 8500));
      if (i % 6 === 2) add(date, "card1", "Harbor Ramen", "restaurants", -rand(2800, 7500));
      if (i % 3 === 1) add(date, "card1", "Bluebird Coffee", "coffee", -rand(450, 850));
      if (i % 11 === 5) add(date, "card2", "Trailhead Outfitters", "shopping", -rand(3e3, 14e3));
      if (i % 3 === 0) add(date, "card1", "Metro Transit", "transit", -250);
    }
    add("2030-12-08", "card2", "Pine Street Hardware", null, -14800);
    const last = (id) => {
      const t = list.at(-1);
      if (t) t.id = id;
    };
    list.at(-1).categoryConfidence = "low";
    add("2030-12-09", "card1", "Harbor Ramen Group", "restaurants", -8e3);
    last("t-dinner");
    add("2030-11-12", "checking", "Maple Court Deposit Refund", "rent", 15e4);
    last("t-deposit");
    add("2030-12-10", "checking", "Sam Rivera", null, 3e3);
    last("t-sam");
    add("2030-12-05", "card2", "Gear Depot", "shopping", -12e3);
    last("t-gear");
    add("2030-12-06", "checking", "Lee Park", null, 4500);
    last("t-lee");
    add("2030-12-04", "card1", "Group Gift", "shopping", -6e3);
    last("t-gift");
    add("2030-12-05", "checking", "Jo Alvarez", null, 2e3);
    last("t-jo");
    add("2030-10-20", "card1", "Lakeside Cabin", "travel", -2e4);
    add("2030-12-06", "checking", "Riley Chen", "travel", 5e3);
    add("2030-12-05", "checking", "Casey Lin", "travel", 2e3);
    add("2030-12-03", "checking", "Venmo", "restaurants", -1800);
    list.at(-1).rawDescription = "VENMO PAYMENT RILEY CHEN";
    list.at(-1).reviewed = true;
    last("t-venmo");
    add("2030-12-07", "card2", "Trailhead Outfitters Return", "shopping", 9e4);
    last("t-return");
    add("2030-12-02", "card1", "Lantern Cafe", "coffee", -163);
    list.at(-1).reviewed = true;
    last("t-cafe-posted");
    add("2030-12-02", "card1", "Lantern Cafe", "coffee", -163);
    last("t-cafe-pending");
    list.at(-1).pending = true;
    list.at(-1).reviewed = true;
    add("2030-12-02", "card1", "Metro Transit Refund", "transit", 1500);
    last("t-transit-refund");
    list.at(-1).pending = true;
    list.at(-1).reviewed = true;
    for (const t of list) {
      if (t.merchant === "Corner Market") t.logoUrl = LOGO;
      if (t.merchant === "Skyway Air") t.tagIds = ["trip"];
      if (t.merchant === "Ironworks Gym") t.tagIds = ["work"];
    }
    return list.reverse();
  };
  var LOGO = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Crect width='20' height='20' fill='%230f766e'/%3E%3Ctext x='10' y='14.5' font-size='12' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='white'%3EC%3C/text%3E%3C/svg%3E";
  var demoTransfers = (list) => {
    const out = list.find(
      (t) => t.date === "2030-12-07" && t.categoryId === "transfer" && t.amountCents < 0
    );
    const into = list.find(
      (t) => t.date === "2030-12-07" && t.categoryId === "transfer" && t.amountCents > 0
    );
    return out && into ? [{ id: "pair1", outId: out.id, inId: into.id, confirmed: true }] : [];
  };

  // ../core/src/demo/snapshot.ts
  var demoSnapshot = () => {
    const transactions = demoTransactions();
    return {
      asOf: DEMO_TODAY,
      accounts: demoAccounts(),
      categories: demoCategories(),
      transactions,
      transferPairs: demoTransfers(transactions),
      budgetSettings: {
        savingsTargetCents: 1e5,
        offCategoryIds: [],
        sinkingFunds: [{ categoryId: "insurance", targetCents: 9e4, dueDate: "2031-03-15" }]
      },
      paybackLinks: [{ id: "pl2", chargeId: "t-gear", paybackId: "t-lee", confirmed: true }],
      tags: [
        { id: "trip", name: "trip" },
        { id: "work", name: "work" }
      ],
      budget: demoBudget(),
      recurring: demoRecurring(),
      goals: demoGoals(),
      rules: demoRules(),
      holdings: []
    };
  };

  // ../core/src/money.ts
  var usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  var formatCents = (cents) => {
    if (!Number.isInteger(cents)) throw new RangeError(`Not whole cents: ${cents}`);
    return usd.format(cents / 100 + 0);
  };
  var formatDollars = (cents) => {
    if (!Number.isFinite(cents)) throw new RangeError(`Not a finite amount: ${cents}`);
    const whole = Math.round(Math.abs(cents) / 100);
    const text2 = `$${whole.toLocaleString("en-US")}`;
    return cents < 0 && whole !== 0 ? `-${text2}` : text2;
  };
  var MINUS = "\u2212";
  var formatSigned = (cents) => {
    const text2 = formatDollars(Math.abs(cents));
    if (Math.round(Math.abs(cents) / 100) === 0) return text2;
    return `${cents < 0 ? MINUS : "+"}${text2}`;
  };

  // ../core/src/review/queue.ts
  var WINDOW_DAYS = 60;
  var MAX_SUGGESTIONS = 3;
  var newestFirst = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  var normalize = (text2) => text2.trim().replace(/\s+/g, " ").toLowerCase();
  var ranked = (counts) => [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([id]) => id);
  var popularCategories = (snapshot) => {
    const counts = /* @__PURE__ */ new Map();
    for (const t of expenseTransactions(snapshot))
      if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
    return ranked(counts);
  };
  var incomeCategories = (snapshot) => snapshot.categories.filter((c) => c.kind === "income" && !c.disabled).map((c) => c.id);
  var spreadAcrossGroups = (snapshot, popular) => {
    const rank = (id) => {
      const at = popular.indexOf(id);
      return at < 0 ? popular.length : at;
    };
    const flexible = snapshot.categories.filter((c) => c.kind === "expense" && c.variability === "flexible" && !c.disabled).sort((a, b) => rank(a.id) - rank(b.id));
    const leaders = /* @__PURE__ */ new Map();
    for (const c of flexible) if (!leaders.has(c.group)) leaders.set(c.group, c.id);
    return [.../* @__PURE__ */ new Set([...popular.slice(0, 1), ...leaders.values(), ...popular])];
  };
  var suggestionsFor = (snapshot, t, popular) => {
    const merchant = normalize(t.merchant);
    const counts = /* @__PURE__ */ new Map();
    for (const other of snapshot.transactions) {
      if (other.id === t.id || !other.categoryId || normalize(other.merchant) !== merchant) continue;
      counts.set(other.categoryId, (counts.get(other.categoryId) ?? 0) + 1);
    }
    const fallback = t.amountCents > 0 ? [...incomeCategories(snapshot), ...popular] : spreadAcrossGroups(snapshot, popular);
    const picks = [...t.categoryId ? [t.categoryId] : [], ...ranked(counts), ...fallback];
    return [...new Set(picks)].slice(0, MAX_SUGGESTIONS);
  };
  var windowStart = (snapshot) => addDays(snapshot.asOf, -WINDOW_DAYS);
  var heldCredits = (snapshot) => {
    const since = windowStart(snapshot);
    const months = new Set(
      snapshot.transactions.filter((t) => t.date >= since).map((t) => monthOf(t.date))
    );
    const held = new Set([...months].flatMap((month) => bigRefunds(snapshot, month)));
    const linked = new Set((snapshot.paybackLinks ?? []).map((l) => l.paybackId));
    return snapshot.transactions.filter(
      (t) => held.has(t.id) && t.date >= since && !linked.has(t.id)
    );
  };
  var outOfScope = (snapshot) => {
    const linkedPaybacks = (snapshot.paybackLinks ?? []).map((l) => l.paybackId);
    const incomeIds = new Set(
      snapshot.categories.filter((c) => c.kind === "income").map((c) => c.id)
    );
    const skipped = /* @__PURE__ */ new Set([
      ...findTransferPairs(snapshot).flatMap((p) => [p.outId, p.inId]),
      ...linkedPaybacks
    ]);
    for (const t of snapshot.transactions)
      if (t.categoryId && incomeIds.has(t.categoryId)) skipped.add(t.id);
    return skipped;
  };
  var reviewQueue = (snapshot) => {
    const refunds = heldCredits(snapshot).filter((t) => t.countAsSpending === void 0).sort(newestFirst);
    const taken = new Set(refunds.map((t) => t.id));
    const skipped = outOfScope(snapshot);
    const popular = popularCategories(snapshot);
    const reviews = snapshot.transactions.filter((t) => !t.reviewed && !t.pending && !taken.has(t.id) && !skipped.has(t.id)).sort(newestFirst);
    const item = (transaction, kind) => ({
      transaction,
      kind,
      suggestions: suggestionsFor(snapshot, transaction, popular)
    });
    return [...refunds.map((t) => item(t, "refund")), ...reviews.map((t) => item(t, "review"))];
  };

  // ../core/src/period/strip.ts
  var shadedDays = (snapshot, start, end, today) => {
    const range = { ...periodOf("day", start), end };
    const spend = spendByDate(snapshot, [range]);
    const days = daysOf(range);
    return days.map((date) => ({
      date,
      spentCents: spend(date),
      shade: shadeOf(spend(date)),
      future: date > today
    }));
  };
  var trailingDays = (snapshot, today, count) => shadedDays(snapshot, addDays(today, -364), today, today).slice(-count);

  // ../core/src/period/rooms.ts
  var HEAT_DAYS = 14;
  var doneFraction = (snapshot, today) => {
    const settled = snapshot.transactions.filter(
      (t) => !t.pending && monthOf(t.date) === monthOf(today)
    );
    return settled.length === 0 ? 1 : settled.filter((t) => t.reviewed).length / settled.length;
  };
  var roomFigures = (snapshot, today) => {
    const month = monthOf(today);
    const hero = heroFigures(snapshot, month, today);
    const flex = flexBudget(snapshot, month);
    return {
      spending: {
        spentCents: hero.spentCents,
        heat: trailingDays(snapshot, today, HEAT_DAYS).map((d) => d.shade)
      },
      review: { count: reviewQueue(snapshot).length, doneFraction: doneFraction(snapshot, today) },
      plan: { flexLeftCents: flex.leftCents, usedFraction: flex.usedFraction },
      wealth: {
        netWorthCents: snapshot.accounts.filter((a) => !a.closedOn).reduce((sum3, a) => sum3 + a.balanceCents, 0)
      }
    };
  };

  // package.json
  var version = "0.1.0";

  // src/methods.ts
  var formatters = { dollars: formatDollars, cents: formatCents, signed: formatSigned };
  var formatter = (style) => {
    if (!Object.hasOwn(formatters, style)) throw new Error(`Unknown style: ${style}`);
    return formatters[style];
  };
  var methods = {
    version: () => ({ version }),
    today: (input) => ({ today: todayIso(/* @__PURE__ */ new Date(), text(input, "timeZone")) }),
    demo: () => ({ snapshot: demoSnapshot(), today: DEMO_TODAY }),
    rooms: (input) => roomFigures(object(input, "snapshot"), isoDate(input, "today")),
    format: (input) => ({ text: formatter(text(input, "style"))(num(input, "cents")) })
  };

  // src/call.ts
  var call = (method, input) => {
    try {
      const run = Object.hasOwn(methods, method) ? methods[method] : void 0;
      if (!run) throw new Error(`Unknown method: ${method}`);
      return JSON.stringify(run(parseInput(input)));
    } catch (error) {
      return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
    }
  };

  // src/index.ts
  Object.assign(globalThis, { Finances: { call } });
})();
