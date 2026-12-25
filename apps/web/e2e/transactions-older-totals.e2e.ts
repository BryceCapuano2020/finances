import {
  addDays,
  addMonths,
  categoryGroupsView,
  DEMO_TODAY,
  dayTotals,
  demoSnapshot,
  filterTransactions,
  formatNet,
  historyStart,
  listedRows,
  listTotal,
  rowTitle,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const PAGE = 500;
const LONGEST_READ_DAYS = 731;
const OLD_MONTH = addMonths(historyStart(DEMO_TODAY).slice(0, 7), -2);

const household = (seed: number, size = 900): Snapshot => {
  let state = seed;
  const below = (max: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % max;
  };
  const demo = demoSnapshot();
  const spending = demo.categories.filter((c) => c.kind === "expense").slice(0, 4);
  const template = demo.transactions[0] as Transaction;
  const transactions = Array.from({ length: size }, (_, i): Transaction => {
    const date = addDays(DEMO_TODAY, -below(800));
    return {
      ...template,
      id: `r${String(i).padStart(5, "0")}`,
      date,
      amountCents: below(9) === 0 ? 100 + below(3000) : -(100 + below(9000)),
      merchant: `Sample Stall ${below(12)}`,
      categoryId: (spending[below(spending.length)] as { id: string }).id,
      pending: false,
      reviewed: true,
      splits: undefined,
      tagIds: [],
    };
  }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return {
    ...demo,
    transactions,
    transferPairs: [],
    paybackLinks: [],
    rules: [],
    schedule: [],
    recurring: [],
  };
};

const serveFrom = (full: Snapshot) => ({
  "GET /api/snapshot": (r: Route) => {
    const query = new URL(r.request().url()).searchParams;
    const since = query.get("from");
    const to = query.get("to") ?? DEMO_TODAY;
    if (since && to > addDays(since, LONGEST_READ_DAYS)) return r.fulfill({ status: 400 });
    const read = windowed({ ...full }, since ?? "0001-01-01");
    return r.fulfill({
      json: { ...read, transactions: read.transactions.filter((t) => t.date <= to) },
    });
  },
  "GET /api/transactions": (r: Route) => {
    const query = new URL(r.request().url()).searchParams;
    const [date, id] = (query.get("before") ?? "9999|").split("|") as [string, string];
    const from = query.get("from") ?? "0000";
    const to = query.get("to") ?? "9999";
    const rows = full.transactions.filter(
      (t) =>
        t.date >= from &&
        t.date <= to &&
        (t.date < date || (t.date === date && (id === "" || t.id < id))),
    );
    return r.fulfill({ json: rows.slice(0, Number(query.get("limit") ?? PAGE)) });
  },
});

const expectDays = async (page: Page, full: Snapshot) => {
  const totals = dayTotals(full, listedRows(full, full.transactions)).totals;
  await expect(async () => {
    const shown = await page.locator("section[aria-label] > .day-head").evaluateAll((heads) =>
      heads.map((h) => ({
        date: h.parentElement?.getAttribute("aria-label") ?? "",
        total: h.querySelector(".num")?.textContent ?? "",
      })),
    );
    expect(shown.length).toBeGreaterThan(0);
    for (const day of shown) {
      const cents = totals.get(day.date) ?? 0;
      expect(day, day.date).toEqual({ date: day.date, total: cents ? formatNet(cents) : "" });
    }
  }).toPass();
};

const expectGroups = async (page: Page, full: Snapshot, from: string, to: string) => {
  const rows = full.transactions.filter((t) => t.date >= from && t.date <= to);
  const groups = categoryGroupsView({ ...full }, rows);
  for (const group of groups) {
    const head = page.locator(`[data-category-group="${group.key}"] .cat-head`);
    await expect(head.locator(".cat-total")).toHaveText(formatNet(group.cents));
  }
};

const scrollDown = async (page: Page) => {
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 100_000);
};

const from = `${OLD_MONTH}-01`;
const to = `${OLD_MONTH}-28`;

for (const seed of [3, 17, 2029]) {
  const full = household(seed);

  test(`older days show their totals under a date filter, household ${seed}`, async ({ page }) => {
    await openLive(page, `/spending/transactions?from=${from}&to=${to}`, serveFrom(full));
    await expectDays(page, full);
  });

  test(`older days show their totals after scrolling, household ${seed}`, async ({ page }) => {
    await openLive(page, "/spending/transactions", serveFrom(full));
    const more = page.getByRole("button", { name: "Load older" });
    const oldest = page.locator(`[data-tx-id="${(full.transactions.at(-1) as Transaction).id}"]`);
    await expect(async () => {
      await scrollDown(page);
      await expect(more).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(
      page.locator("section[aria-label] > .day-head").last().locator(".num"),
    ).toHaveCount(0);
    await expect(async () => {
      await scrollDown(page);
      if (await more.isVisible()) await more.click();
      await expect(oldest).toBeAttached({ timeout: 100 });
    }).toPass();
    await expectDays(page, full);
  });

  test(`every group of an older month shows its total, household ${seed}`, async ({ page }) => {
    const url = `/spending/transactions?from=${from}&to=${to}&group=category`;
    await openLive(page, url, serveFrom(full));
    await expectGroups(page, full, from, to);
  });
}

test("the All categories link of an older month opens groups with totals", async ({ page }) => {
  const full = household(5);
  await openLive(page, `/spending?p=month:${from}`, serveFrom(full));
  await page.getByRole("link", { name: "All categories" }).click();
  await expectGroups(page, full, from, `${OLD_MONTH}-31`);
});

test("grouped with no date filter, every heading covers history before its rows are loaded", async ({
  page,
}) => {
  const full = household(11);
  const served = serveFrom(full);
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await openLive(page, "/spending/transactions?group=category", {
    ...served,
    "GET /api/snapshot": async (r: Route) => {
      if (!new URL(r.request().url()).searchParams.has("from")) await held;
      await served["GET /api/snapshot"](r);
    },
  });
  const heads = page.locator(".cat-head");
  await expect(heads.first()).toBeVisible();
  await expect(heads.locator(".cat-total")).toHaveCount(0);
  release();
  await expectGroups(page, full, "0000", "9999");
  for (const group of categoryGroupsView(full, full.transactions)) {
    const count = page.locator(`[data-category-group="${group.key}"] .cat-count`);
    await expect(count).toHaveText(String(group.count));
  }
});

test("grouped under a date filter reads back only to its start", async ({ page }) => {
  const full = household(31);
  const asked: string[] = [];
  const served = serveFrom(full);
  const url = `/spending/transactions?from=${from}&to=${DEMO_TODAY}&group=category`;
  await openLive(page, url, {
    ...served,
    "GET /api/snapshot": (r: Route) => {
      asked.push(new URL(r.request().url()).searchParams.get("from") ?? "all");
      return served["GET /api/snapshot"](r);
    },
  });
  await expectGroups(page, full, from, DEMO_TODAY);
  expect(asked).not.toContain("all");
  expect(asked.every((asked) => asked >= from)).toBe(true);
});

test("the day view reads no further back than the rows it lists", async ({ page }) => {
  const full = household(23);
  const asked: string[] = [];
  const served = serveFrom(full);
  await openLive(page, "/spending/transactions", {
    ...served,
    "GET /api/snapshot": (r: Route) => {
      asked.push(new URL(r.request().url()).searchParams.get("from") ?? "all");
      return served["GET /api/snapshot"](r);
    },
  });
  await expectDays(page, full);
  expect(asked).not.toContain("all");
});

test("@timing a 10,000 row ledger grouped by category", async ({ page }, info) => {
  const full = household(29, 10_000);
  await openLive(page, "/spending", serveFrom(full));
  const measure = async (
    name: string,
    open: () => Promise<unknown>,
    ready: () => Promise<unknown>,
  ) => {
    const start = Date.now();
    await open();
    await ready();
    info.annotations.push({ type: name, description: `${Date.now() - start} ms` });
    console.log(name, Date.now() - start, "ms");
  };
  await measure(
    "day view rows",
    () => page.goto("#/spending/transactions"),
    () => expect(page.locator("[data-tx-id]").first()).toBeVisible(),
  );
  await page.goto("#/spending");
  const firstHeading = () => expect(page.locator(".cat-head").first()).toBeVisible();
  await measure(
    "grouped headings",
    () => page.goto("#/spending/transactions?group=category"),
    firstHeading,
  );
  await measure(
    "grouped totals over every row",
    async () => {},
    () => expect(async () => expectGroups(page, full, "0000", "9999")).toPass({ timeout: 60_000 }),
  );
});

const groupedWithSlowReread = async (page: Page, full: Snapshot) => {
  const served = serveFrom(full);
  let holding = false;
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await openLive(page, "/spending/transactions?group=category", {
    ...served,
    "GET /api/snapshot": async (r: Route) => {
      if (holding && !new URL(r.request().url()).searchParams.has("from")) await held;
      await served["GET /api/snapshot"](r);
    },
  });
  await expectGroups(page, full, "0000", "9999");
  const groups = categoryGroupsView(full, full.transactions);
  const [first, second] = groups as [(typeof groups)[number], (typeof groups)[number]];
  const row = page.locator(`[data-category-group="${first.key}"] [data-tx-id]`).first();
  const id = (await row.getAttribute("data-tx-id")) as string;
  return {
    id,
    first,
    second,
    hold: () => {
      holding = true;
    },
    release,
    open: () => row.locator(".tx-main").click(),
  };
};

const countOf = (page: Page, key: string) =>
  page.locator(`[data-category-group="${key}"] .cat-count`);

test("an edit moves its row at once while history is read again", async ({ page }) => {
  const full = household(13);
  const slow = await groupedWithSlowReread(page, full);
  await page.route(`**/api/transactions/${slow.id}`, async (r) => {
    const patch = r.request().postDataJSON() as Partial<Transaction>;
    full.transactions = full.transactions.map((t) => (t.id === slow.id ? { ...t, ...patch } : t));
    await r.fulfill({ json: full.transactions.find((t) => t.id === slow.id) });
  });
  slow.hold();
  await slow.open();
  const name = full.categories.find((c) => c.id === slow.second.categoryId)?.name as string;
  await pick(page.locator(".drawer"), "Category", name);
  await expect(countOf(page, slow.first.key)).toHaveText(String(slow.first.count - 1));
  await expect(countOf(page, slow.second.key)).toHaveText(String(slow.second.count + 1));
  await expect(page.locator(".cat-total")).toHaveCount(0);
  slow.release();
  await expectGroups(page, full, "0000", "9999");
});

test("a deleted row stays out of its heading while history is read again", async ({ page }) => {
  const full = household(19);
  const slow = await groupedWithSlowReread(page, full);
  let deleted = false;
  await page.route("**/api/transactions", async (r) => {
    if (r.request().method() !== "DELETE") return r.fallback();
    full.transactions = full.transactions.filter((t) => t.id !== slow.id);
    deleted = true;
    await r.fulfill({ json: {} });
  });
  slow.hold();
  await slow.open();
  await page.locator(".drawer").getByRole("button", { name: "Delete" }).click();
  await expect(countOf(page, slow.first.key)).toHaveText(String(slow.first.count - 1));
  await expect(async () => {
    await page.clock.runFor(5_000);
    expect(deleted).toBe(true);
  }).toPass();
  await page.clock.runFor(2_000);
  await expect(countOf(page, slow.first.key)).toHaveText(String(slow.first.count - 1));
  await expect(page.locator(".cat-total")).toHaveCount(0);
  slow.release();
  await expectGroups(page, full, "0000", "9999");
});

test("re-dating the last loaded row leaves the other day totals", async ({ page }) => {
  const full = household(7);
  await openLive(page, "/spending/transactions", serveFrom(full));
  const last = full.transactions[PAGE - 1] as Transaction;
  await page.route(`**/api/transactions/${last.id}`, (r) => r.fulfill({ json: {} }));
  const newest = page.locator("section[aria-label] > .day-head").first().locator(".num");
  await expect(newest).toHaveCount(1);
  const row = page.locator(`[data-tx-id="${last.id}"]`);
  await expect(async () => {
    await scrollDown(page);
    await expect(row).toBeAttached({ timeout: 100 });
  }).toPass();
  await row.locator(".tx-main").click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: /^Date/ }).click();
  await drawer.getByLabel("Date").fill(DEMO_TODAY);
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
  await drawer.getByLabel("Date").press("Enter");
  await saved;
  await expect(newest).toHaveCount(1);
});

const withSplits = (full: Snapshot): Snapshot => {
  const categories = [...new Set(full.transactions.map((t) => t.categoryId as string))];
  return {
    ...full,
    transactions: full.transactions.map((t, i) => {
      if (i % 7 !== 0) return t;
      const part = Math.round(t.amountCents / 3);
      return {
        ...t,
        splits: [
          { categoryId: categories[i % categories.length] as string, amountCents: part },
          {
            categoryId: categories[(i + 1) % categories.length] as string,
            amountCents: t.amountCents - part,
          },
        ],
      };
    }),
  };
};

const matching = (full: Snapshot, params: URLSearchParams) => {
  const query = {
    text: params.get("text") ?? params.get("q") ?? undefined,
    categoryIds: [...params.getAll("categoryId"), ...params.getAll("cat")],
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
  };
  const rows = filterTransactions(listedRows(full, full.transactions), query, full.categories, {
    titleOf: (t) => rowTitle(t, undefined).title,
    reviewQueueIds: new Set(),
  });
  return { query, rows };
};

const serveSearch = (full: Snapshot) => ({
  ...serveFrom(full),
  "GET /api/transactions": (r: Route) => {
    const params = new URL(r.request().url()).searchParams;
    const [date, id] = (params.get("before") ?? "9999|").split("|") as [string, string];
    const rows = matching(full, params).rows.filter(
      (t) => t.date < date || (t.date === date && (id === "" || t.id < id)),
    );
    return r.fulfill({ json: rows.slice(0, Number(params.get("limit") ?? PAGE)) });
  },
  "GET /api/transactions/total": (r: Route) => {
    const params = new URL(r.request().url()).searchParams;
    const { query, rows } = matching(full, params);
    const grouped = params.get("grouped") === "1";
    return r.fulfill({
      json: listTotal({ ...full }, rows, { categoryIds: query.categoryIds, grouped }),
    });
  },
});

const dollars = (text: string) =>
  Number(text.replace(/[^\d]/g, "")) * (text.startsWith("+") ? -1 : 1);

const expectHeadingsMakeTotal = async (page: Page) => {
  await expect(async () => {
    const total = await page.locator(".list-total .value").textContent({ timeout: 500 });
    const heads = await page.locator(".cat-head").count();
    const shown = await page.locator(".cat-head .cat-total").allTextContents();
    expect(shown).toHaveLength(heads);
    expect(shown.reduce((sum, text) => sum + dollars(text), 0)).toBe(dollars(total ?? ""));
  }).toPass();
};

for (const seed of [41, 97]) {
  const full = withSplits(household(seed, 2000));
  const [first, second] = [...new Set(full.transactions.map((t) => t.categoryId as string))];
  const filters = {
    "two categories": `cat=${first}&cat=${second}`,
    "a search": "q=Stall+1",
    "a category since an old month": `cat=${first}&from=${from}`,
  };

  for (const [name, filter] of Object.entries(filters))
    test(`headings add up to the search total with ${name}, household ${seed}`, async ({
      page,
    }) => {
      const url = `/spending/transactions?${filter}&group=category`;
      await openLive(page, url, serveSearch(full));
      await expectHeadingsMakeTotal(page);
      const { query, rows } = matching(full, new URLSearchParams(filter));
      const total = listTotal({ ...full }, rows, {
        categoryIds: query.categoryIds,
        grouped: true,
      });
      await expect(page.locator(".list-total .value")).toHaveText(formatNet(total?.cents ?? 0));
    });

  test(`older days of a filtered list count only the matching part, household ${seed}`, async ({
    page,
  }) => {
    const url = `/spending/transactions?cat=${first}&from=${from}&to=${to}`;
    await openLive(page, url, serveSearch(full));
    const { query, rows } = matching(
      full,
      new URLSearchParams(`cat=${first}&from=${from}&to=${to}`),
    );
    const totals = dayTotals(full, rows, { categoryIds: query.categoryIds }).totals;
    for (const [date, cents] of totals)
      await expect(page.locator(`section[aria-label="${date}"] > .day-head .num`)).toHaveText(
        formatNet(cents),
      );
  });
}
