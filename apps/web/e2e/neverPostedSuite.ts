import { DEMO_TODAY, historyStart, windowed } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { outlastToast, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const HOLD = "monarch:hold";

const withHold = (held = true) => {
  const base = demoSnapshot();
  const feed = base.transactions.find((t) => t.amountCents < 0 && !t.pending);
  if (!feed) throw new Error("demo has no posted charge");
  const hold = {
    ...feed,
    id: HOLD,
    date: "2026-12-01",
    amountCents: -10_000,
    merchant: "Harbor Fuel Hold",
    rawDescription: "HARBOR FUEL HOLD",
    pending: true,
    reviewed: true,
  };
  const { splits: _splits, countAsSpending: _count, ...row } = hold;
  const bank = { ...feed, id: "plaid:later", date: "2026-12-09", merchant: "Corner Grocer" };
  const earlier = { ...bank, id: "plaid:earlier", date: "2026-11-20" };
  const fuel = {
    ...bank,
    id: "plaid:fuel",
    date: "2026-12-04",
    amountCents: -4_300,
    merchant: "Harbor Fuel Hold",
    rawDescription: "HARBOR FUEL",
  };
  const snapshot = {
    ...base,
    accounts: base.accounts.map((a) =>
      a.id === feed.accountId ? { ...a, source: "plaid" as const } : a,
    ),
    transactions: [...(held ? [row] : []), bank, earlier, fuel, ...base.transactions].sort((a, b) =>
      b.date.localeCompare(a.date),
    ),
  };
  return snapshot;
};

const open = async (page: Page, held = true, route = "/spending/transactions") => {
  const snapshot = withHold(held);
  const sent: string[] = [];
  await openLive(page, route, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${HOLD}`]: (r: Route) => {
      sent.push(r.request().postData() ?? "");
      return r.fulfill({ json: {} });
    },
  });
  return sent;
};

const tagged = (rows: ReturnType<Page["locator"]>) =>
  expect(rows.getByText("Never posted", { exact: true })).toHaveCount(1);

// A hash change returns before the app has drawn the new page, and the old page stays up as a
// copy until the new one is ready. Reading before then can read the old page, or both.
const visit = async (page: Page, path: string) => {
  await page.goto(`/#${path}`);
  await expect(page.locator(`main[data-route="${path}"] .route-slot:not([data-hold])`)).toHaveCount(
    1,
  );
};

const figures = async (page: Page, held: boolean) => {
  const category = withHold().transactions.find((t) => t.id === HOLD)?.categoryId ?? "";
  const text = async (selector: string) => {
    await expect(page.locator(selector)).toHaveCount(1);
    await expect(page.locator(selector)).not.toHaveText("$0");
    return (await page.locator(selector).textContent()) ?? "";
  };

  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, held, "/spending");
  const day = page.locator('.cal-day[data-date="2026-12-01"]');
  const calendar = (await day.locator(".cal-amt").textContent()) ?? "";
  await day.click();
  const dayList = await text(".day-list .total");
  if (held) await tagged(page.locator(".day-list"));

  await visit(page, "/spending/transactions");
  const list = await text('section[aria-label="2026-12-01"] .day-head');
  const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
  if (held) {
    await tagged(row);
    await row.locator(".tx-main").click();
    await tagged(page.locator(".drawer"));
    await expect(page.locator(".drawer").getByRole("button", { name: "Add bill" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await page.locator(".palette-input").fill("Harbor Fuel");
    const hit = page.locator(".palette-list [role=option]", { hasText: "Tue, Dec 1" });
    await tagged(hit);
    await page.keyboard.press("Escape");
  }

  await visit(page, `/spending/merchant/${encodeURIComponent("Harbor Fuel Hold")}`);
  await page.mouse.move(0, 0);
  const merchant = await text(".obj-page .obj-figure .value");
  const chart = await page
    .locator('.obj-chart-wrap [aria-label^="Dec "]')
    .getAttribute("aria-label");

  await visit(page, `/spending/category/${encodeURIComponent(category)}`);
  const categoryFigure = await text(".obj-page .obj-figure .value");
  if (held)
    await expect(page.locator(`[data-category-transactions] [data-tx-id="${HOLD}"]`)).toHaveCount(
      0,
    );

  return { calendar, dayList, list, merchant, chart, category: categoryFigure };
};

const loadedYear = () => {
  const whole = withHold();
  const moved = whole.categories.find((c) => c.kind === "transfer")?.id ?? "";
  const earlier = whole.transactions.find((t) => t.id === "plaid:earlier");
  if (!earlier) throw new Error("no earlier bank row");
  const full = {
    ...whole,
    transactions: [
      ...whole.transactions.map((t) => (t.id === HOLD ? { ...t, categoryId: moved } : t)),
      { ...earlier, id: "plaid:long-ago", date: "2020-01-01" },
    ],
  };
  return windowed(full as never, "2026-01-01");
};

// The list also reads further back for the totals of its older rows. Only the
// reads of the loaded year are the re-reads these tests count.
const isYearRead = (request: { url: () => string }) =>
  request.url().includes(`/api/snapshot?from=${historyStart(DEMO_TODAY)}&`);

const openBehind = async (
  page: Page,
  answer: (r: Route, json: unknown, read: number) => Promise<void>,
  patchStatus = 200,
) => {
  const whole = withHold();
  const hold = whole.transactions.find((t) => t.id === HOLD);
  const later = whole.transactions.find((t) => t.id === "plaid:later");
  if (!hold || !later) throw new Error("fixture lost a row");
  const bank = { ...later, merchant: "Harbor Depot" };
  const older = [
    { ...hold, date: "2025-11-01" },
    { ...bank, id: "plaid:first", date: "2025-01-02" },
    { ...bank, id: "plaid:second", date: "2025-11-06" },
    { ...bank, id: "plaid:newest", date: "2025-11-07" },
  ];
  // The loaded year has no bank row of its own, so the older ones decide the tag.
  const own = whole.transactions.filter((t) => t.id !== HOLD && !t.id.startsWith("plaid:"));
  let saved = { ...whole, transactions: [...own, ...older] };
  let reads = 0;
  const change = (
    id: string,
    patch: Partial<(typeof saved.transactions)[number]>,
  ): typeof saved => ({
    ...saved,
    transactions: saved.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  });
  await openLive(page, "/spending/transactions?q=Harbor", {
    // The second read is the one after the delete. It answers with what was saved when asked.
    "GET /api/snapshot": async (r) => {
      const json = windowed(saved as never, "2026-01-01");
      if (!isYearRead(r.request())) return r.fulfill({ json });
      reads += 1;
      await answer(r, json, reads);
    },
    "GET /api/transactions": (r) => r.fulfill({ json: saved.transactions }),
    "DELETE /api/transactions": (r: Route) => {
      saved = {
        ...saved,
        transactions: saved.transactions.filter((t) => t.id !== "plaid:newest"),
      };
      return r.fulfill({ json: {} });
    },
    [`PATCH /api/transactions/${HOLD}`]: (r: Route) => {
      if (patchStatus === 200) saved = change(HOLD, r.request().postDataJSON());
      return r.fulfill({ status: patchStatus, json: {} });
    },
  });
  return {
    newest: page.locator('.tx-block[data-tx-id="plaid:newest"]'),
    tag: page.locator(`.tx-block[data-tx-id="${HOLD}"]`).getByText("Never posted", { exact: true }),
    reads: () => reads,
    renameBankCategory: (name: string) => {
      saved = {
        ...saved,
        categories: saved.categories.map((c) => (c.id === bank.categoryId ? { ...c, name } : c)),
      };
    },
  };
};

export const defineNeverPostedTests = () => {
  test("a charge refiled out of transfers is tagged without a reload", async ({ page }) => {
    const snapshot = loadedYear();
    await openLive(page, "/spending/transactions", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
      [`PATCH /api/transactions/${HOLD}`]: (r: Route) => r.fulfill({ json: {} }),
    });
    const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
    const tag = row.getByText("Never posted", { exact: true });
    await row.locator(".tx-main").click();
    await expect(tag).toHaveCount(0);
    await pick(page.locator(".drawer"), "Category", "Restaurants");
    await expect(tag).toHaveCount(1);
  });

  for (const saveDuringRead of [false, true])
    test(`a tag holds after the newest bank row behind it is deleted${saveDuringRead ? ", with a save during the re-read" : ""}`, async ({
      page,
    }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const server = await openBehind(page, async (r, json, read) => {
        if (saveDuringRead && read === 2) await held;
        await r.fulfill({ json });
      });
      const { newest, tag } = server;
      await newest.locator(".tx-main").click();
      // The delete is sent when its Undo toast leaves, so wait for the read it causes.
      const reread = page.waitForRequest(isYearRead);
      await page.locator(".drawer").getByRole("button", { name: "Delete" }).click();
      if (saveDuringRead) {
        await outlastToast(page);
        await reread;
        await expect.poll(server.reads).toBe(2);
        const hold = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
        await hold.locator(".tx-main").click();
        const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
        await pick(page.locator(".drawer:not(.leaving)"), "Category", "Restaurants");
        await saved;
        release();
        await expect.poll(server.reads).toBe(3);
        await expect(hold).toContainText("Restaurants");
      } else await reread;
      await expect(newest).toHaveCount(0);
      await expect(tag).toHaveCount(1);
    });

  const deleteWithLostRead = async (page: Page) => {
    let failing = true;
    const server = await openBehind(page, (r, json, read) =>
      read > 1 && failing ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json }),
    );
    await server.newest.locator(".tx-main").click();
    const lost = page.waitForResponse((r) => isYearRead(r.request()));
    await page.locator(".drawer").getByRole("button", { name: "Delete" }).click();
    await outlastToast(page);
    await lost;
    await expect(server.newest).toHaveCount(0);
    await expect(server.tag).toHaveCount(0);
    return {
      ...server,
      recover: () => {
        failing = false;
      },
    };
  };

  const events = {
    "coming back to the tab": (page: Page) =>
      page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      }),
    "the page becoming visible": (page: Page) =>
      page.evaluate(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      }),
    "the next save": async (page: Page) => {
      await page.locator(`.tx-block[data-tx-id="${HOLD}"] .tx-main`).click();
      const notes = page.locator(".drawer:not(.leaving)").getByLabel("Notes");
      await notes.fill("checked");
      await notes.press("Tab");
    },
  };

  for (const [name, happens] of Object.entries(events))
    test(`a read lost after a delete is done on ${name}`, async ({ page }) => {
      const server = await deleteWithLostRead(page);
      server.recover();
      await expect(async () => {
        await happens(page);
        await expect(server.tag).toHaveCount(1, { timeout: 1000 });
      }).toPass();
      expect(server.reads()).toBe(3);
      await visit(page, "/spending");
      await page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      });
      await page.goBack();
      await expect(server.tag).toHaveCount(1);
      expect(server.reads()).toBe(3);
    });

  test("moving to another screen does not do a lost read", async ({ page }) => {
    const server = await deleteWithLostRead(page);
    server.recover();
    let asked = 0;
    page.on("request", (r) => {
      if (isYearRead(r)) asked += 1;
    });
    await visit(page, "/spending");
    await page.goBack();
    await expect(server.newest).toHaveCount(0);
    await expect(page.locator(`.tx-block[data-tx-id="${HOLD}"]`)).toBeVisible();
    expect(asked).toBe(0);
  });

  test("a read lost twice is still owed", async ({ page }) => {
    const server = await deleteWithLostRead(page);
    const again = page.waitForResponse((r) => isYearRead(r.request()));
    await events["coming back to the tab"](page);
    await again;
    await expect(server.tag).toHaveCount(0);
    server.recover();
    await expect
      .poll(async () => {
        await events["coming back to the tab"](page);
        return server.tag.count();
      })
      .toBe(1);
    expect(server.reads()).toBe(4);
  });

  test("a read lost after a refused save is done later, and an older one cannot undo it", async ({
    page,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const server = await openBehind(
      page,
      async (r, json, read) => {
        if (read === 2) return r.fulfill({ status: 500, json: {} });
        if (read === 3) await held;
        await r.fulfill({ json });
      },
      500,
    );
    const hold = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
    const second = page.locator('.tx-block[data-tx-id="plaid:second"]');
    const refuse = async () => {
      await hold.locator(".tx-main").click();
      await pick(page.locator(".drawer:not(.leaving)"), "Category", "Restaurants");
    };
    const lost = page.waitForResponse((r) => isYearRead(r.request()));
    await refuse();
    await lost;
    server.renameBankCategory("North supplies");
    await expect
      .poll(async () => {
        await events["coming back to the tab"](page);
        return server.reads();
      })
      .toBe(3);
    server.renameBankCategory("South supplies");
    await page.keyboard.press("Escape");
    await refuse();
    await expect(second).toContainText("South supplies");
    release();
    await expect.poll(server.reads).toBe(5);
    await expect(second).toContainText("South supplies");
  });

  test("a tag the server judged is read again after an edit", async ({ page }) => {
    const whole = withHold();
    const hold = whole.transactions.find((t) => t.id === HOLD);
    if (!hold) throw new Error("fixture lost a row");
    // An old held charge that does not fit leaves the server to judge it.
    const old = { ...hold, id: "monarch:old", date: "2025-01-05", amountCents: -700 };
    let saved = { ...whole, transactions: [...whole.transactions, old] };
    const loaded = () => windowed(saved as never, "2026-01-01", 0);
    expect(loaded().serverJudged).toBeDefined();
    await openLive(page, "/spending/transactions?q=Harbor", {
      "GET /api/snapshot": (r) => r.fulfill({ json: loaded() }),
      "GET /api/transactions": (r) => r.fulfill({ json: saved.transactions }),
      [`PATCH /api/transactions/${HOLD}`]: (r: Route) => {
        const filed = (t: (typeof saved.transactions)[number]) =>
          t.id === HOLD ? { ...t, categoryId: "restaurants" } : t;
        saved = { ...saved, transactions: saved.transactions.map(filed) };
        return r.fulfill({ json: {} });
      },
    });
    const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
    const tag = row.getByText("Never posted", { exact: true });
    await expect(tag).toHaveCount(1);
    await row.locator(".tx-main").click();
    const reread = page.waitForRequest(isYearRead);
    await pick(page.locator(".drawer"), "Category", "Restaurants");
    await reread;
    await expect(row).toContainText("Restaurants");
    await expect(tag).toHaveCount(1);
  });

  test("a charge paged in from an older year is tagged by the id the server sent", async ({
    page,
  }) => {
    const whole = withHold();
    const hold = whole.transactions.find((t) => t.id === HOLD);
    const bank = whole.transactions.find((t) => t.id === "plaid:later");
    if (!hold || !bank) throw new Error("fixture lost a row");
    const old = { ...hold, id: "monarch:old", date: "2025-01-05", amountCents: -700 };
    const feed = { ...bank, id: "plaid:long-ago", date: "2025-01-01" };
    const full = { ...whole, transactions: [...whole.transactions, old, feed] };
    const loaded = windowed(full as never, "2026-01-01", 0);
    const held = [...loaded.transactions, ...(loaded.evidence ?? [])];
    expect(held.map((t) => t.id)).not.toContain(old.id);
    await openLive(page, "/spending/transactions?q=Harbor", {
      "GET /api/snapshot": (r) => r.fulfill({ json: loaded }),
      "GET /api/transactions": (r) => r.fulfill({ json: full.transactions }),
    });
    await tagged(page.locator(`.tx-block[data-tx-id="${old.id}"]`));
  });

  test("a never posted charge changes no figure on any screen", async ({ page, context }) => {
    const without = await figures(page, false);
    const other = await context.newPage();
    expect(await figures(other, true)).toEqual(without);
    expect(without.merchant).toBe("$43");
  });

  for (const size of SIZES)
    test(`a charge that never posted is tagged and can be included at ${size.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size);
      const sent = await open(page);
      const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
      const tag = row.getByText("Never posted", { exact: true });
      await tag.scrollIntoViewIfNeeded();
      await expect(tag).toBeVisible();
      const box = await tag.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
      await expect(row).toHaveAttribute("data-counted", "none");
      await page.screenshot({
        path: info.outputPath(`never-posted-${size.width}.png`),
        scale: "device",
        animations: "disabled",
      });

      await row.locator(".tx-main").click();
      const hidden = page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" });
      await expect(hidden).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(".drawer").getByText("Never posted", { exact: true }),
      ).toBeVisible();
      await hidden.click();
      await expect(tag).toHaveCount(0);
      await expect(row).not.toHaveAttribute("data-counted", "none");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(tag).toHaveCount(1);
      await expect
        .poll(() => sent)
        .toEqual(['{"countAsSpending":true}', '{"countAsSpending":null}']);
    });
};
