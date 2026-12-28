import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { previewSettled } from "./helpers.ts";
import { openLive } from "./liveApi.ts";
import { openBank, press, row, running } from "./refreshBank.ts";

const figure = (page: Page) => page.locator(".list-total .value");
/** Set directly: in some runs on a Mac the End key leaves the caret at the start. */
const caretToEnd = async (search: Locator) => {
  await search.focus();
  await search.evaluate((e: HTMLInputElement) =>
    e.setSelectionRange(e.value.length, e.value.length),
  );
};
const textOf = (route: Route) => new URL(route.request().url()).searchParams.get("text") ?? "";

/** Sums the matching rows the fake server holds now, so a stale figure shows. */
const spentOn = (rows: () => { merchant: string; amountCents: number }[]) => {
  const asked: string[] = [];
  const total = (r: Route) => {
    const text = textOf(r);
    asked.push(text);
    const cents = rows()
      .filter((t) => t.merchant.includes(text))
      .reduce((sum, t) => sum - t.amountCents, 0);
    return r.fulfill({ json: { label: "spent", cents } });
  };
  return { asked, total };
};

const stall = (id: string, cents: number) => row(id, "Sample Stall", { amountCents: -cents });

/** Rows from before today that the snapshot holds too, so the screen has the whole list. */
const wholeList = async (page: Page) => {
  const demo = demoSnapshot();
  const rows = [
    row("one", "Sample Stall", { amountCents: -4000, date: "2026-12-08" }),
    row("two", "Sample Stand", { amountCents: -1500, date: "2026-12-07" }),
  ];
  const server = spentOn(() => rows);
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await openLive(
    page,
    "/spending/transactions?q=Sta",
    {
      "GET /api/snapshot": (r) => r.fulfill({ json: { ...demo, transactions: rows } }),
      // Only the first text is answered, so the longer ones have just the rows already here.
      "GET /api/transactions": async (r) => {
        if (textOf(r) !== "Sta") await held;
        const found = rows.filter((t) => t.merchant.includes(textOf(r)));
        await r.fulfill({ json: found });
      },
      "GET /api/transactions/total": server.total,
      "PATCH /api/transactions/one": (r) => r.fulfill({ json: {} }),
    },
    "shifted",
  );
  await expect(figure(page)).toHaveText("$55");
  await expect(page.locator("[data-tx-id]")).toHaveCount(2);
  server.asked.length = 0;
  const search = page.getByRole("searchbox", { name: "Search" });
  await caretToEnd(search);
  return { server, search, release };
};

export const defineListTotalRequestTests = () => {
  test("text that narrows a whole list is totalled from its rows, with no request", async ({
    page,
  }) => {
    const { server, search } = await wholeList(page);
    await search.pressSequentially("ll");
    await expect(figure(page)).toHaveText("$40");
    await previewSettled(page);
    expect(server.asked).toEqual([]);
  });

  test("text that no longer narrows the whole list asks the server", async ({ page }) => {
    const { server, search } = await wholeList(page);
    await search.press("Backspace");
    await expect(figure(page)).toHaveText("$55");
    expect(server.asked).toEqual(["St"]);
  });

  test("after an edit the server is asked again", async ({ page }) => {
    const { server, search } = await wholeList(page);
    await search.press("l");
    await expect(figure(page)).toHaveText("$40");
    await page
      .getByRole("button", { name: /mark Sample/i })
      .first()
      .click();
    await expect.poll(() => server.asked).toEqual(["Stal"]);
  });

  test("one key asks for the total once, without waiting for the list", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    const server = spentOn(() => [stall("one", 4000)]);
    await openLive(
      page,
      "/spending/transactions?q=Stal",
      {
        "GET /api/transactions": async (r) => {
          if (textOf(r) === "Stall") await held;
          await r.fulfill({ json: [stall("one", 4000)] });
        },
        "GET /api/transactions/total": server.total,
      },
      "shifted",
    );
    await expect(figure(page)).toHaveText("$40");
    server.asked.length = 0;

    const search = page.getByRole("searchbox", { name: "Search" });
    await caretToEnd(search);
    await search.press("l");
    await expect.poll(() => server.asked).toEqual(["Stall"]);

    const listed = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/transactions");
    release();
    await (await listed).finished();
    await previewSettled(page);
    await previewSettled(page);
    await expect(figure(page)).toHaveText("$40");
    expect(server.asked).toEqual(["Stall"]);
  });

  test("a total that failed is asked again when the list answers", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    const server = spentOn(() => [stall("one", 4000)]);
    let failures = 0;
    await openLive(page, "/spending/transactions?q=Stall", {
      "GET /api/transactions": async (r) => {
        await held;
        await r.fulfill({ json: [stall("one", 4000)] });
      },
      "GET /api/transactions/total": (r) => {
        if (failures) return server.total(r);
        failures += 1;
        return r.fulfill({ status: 500, json: {} });
      },
    });
    await expect.poll(() => failures).toBe(1);
    release();
    await expect(figure(page)).toHaveText("$40");
    expect(server.asked).toEqual(["Stall"]);
  });

  test("an edit and its Undo each ask for the total again", async ({ page }) => {
    const demo = demoSnapshot();
    let rows = [stall("one", 4000), stall("two", 1500)];
    const server = spentOn(() => rows.filter((t) => t.categoryId !== "travel"));
    await openLive(page, "/spending/transactions?q=Stall", {
      "GET /api/snapshot": (r) => r.fulfill({ json: { ...demo, transactions: rows } }),
      "GET /api/transactions": (r) => r.fulfill({ json: rows }),
      "GET /api/transactions/total": server.total,
      "PATCH /api/transactions/one": (r) => {
        rows = rows.map((t) => (t.id === "one" ? { ...t, ...r.request().postDataJSON() } : t));
        return r.fulfill({ json: {} });
      },
    });
    await expect(figure(page)).toHaveText("$55");
    await page.keyboard.press("j");
    await page.keyboard.press("c");
    await page.locator(".tx-picker").getByRole("button", { name: "Travel" }).click();
    await expect(figure(page)).toHaveText("$15");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(figure(page)).toHaveText("$55");
  });

  test("rows a bank sync brings ask for the total again", async ({ page }) => {
    const brought = stall("plaid:brought", 2500);
    const bank = await openBank(page, {
      route: "/spending/transactions?q=Stall",
      rows: [stall("one", 4000)],
      brings: (rows) => [brought, ...rows],
    });
    const server = spentOn(() => bank.rows);
    await page.route("**/api/transactions/total?*", server.total);
    await page.reload();
    await expect(figure(page)).toHaveText("$40");
    await press(page);
    await running(page);
    await bank.release();
    await expect(page.locator('[data-tx-id="plaid:brought"]')).toBeVisible();
    await expect(figure(page)).toHaveText("$65");
  });
};
