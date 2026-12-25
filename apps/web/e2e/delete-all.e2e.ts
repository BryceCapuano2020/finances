import { expect, type Route, test } from "@playwright/test";
import {
  card,
  confirm,
  dialog,
  done,
  openDelete,
  openDialog,
  phrase,
  refused,
} from "./delete-all.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test("the demo has nothing to delete", async ({ page }) => {
  await openDemo(page, "/settings/data");
  await expect(card(page).getByRole("button", { name: "Delete" })).toBeDisabled();
});

for (const width of [1440, 390]) {
  test(`takes DELETE and nothing else, then shows the first run at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const sent = await openDelete(page, [done()]);
    await page.evaluate(() => localStorage.setItem("left-over", "1"));
    await openDialog(page);
    await expect(dialog(page)).toContainText("This cannot be undone.");
    await expect(phrase(page)).toBeFocused();
    const kept = dialog(page).getByText("Cloudflare keeps a copy for up to 30 days.");
    await expect(kept).toBeHidden();
    await dialog(page).getByText("Details", { exact: true }).click();
    await expect(kept).toBeVisible();
    await expect(dialog(page).locator("dd")).toHaveText(["1,284", "6", "2", "1"]);
    for (const typed of ["", "delete", "DELET", "DELETE "]) {
      await phrase(page).fill(typed);
      await expect(confirm(page)).toBeDisabled();
      await phrase(page).press("Enter");
    }
    expect(sent).toEqual([]);
    await expect(dialog(page)).toBeInViewport({ ratio: 1 });
    await phrase(page).fill("DELETE");
    await confirm(page).click();
    await expect(page).toHaveURL(/#\/settings\/connections$/);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("left-over"))).toBeNull();
    expect(sent).toEqual([{ confirm: "DELETE" }]);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("Escape, Cancel and the backdrop leave everything alone", async ({ page }) => {
  const sent = await openDelete(page, []);
  for (const leave of [
    () => page.keyboard.press("Escape"),
    () => dialog(page).getByRole("button", { name: "Cancel" }).click(),
    () => page.mouse.click(5, 5),
  ]) {
    await openDialog(page);
    await phrase(page).fill("DELETE");
    await leave();
    await expect(dialog(page)).toHaveCount(0);
  }
  await openDialog(page);
  await expect(phrase(page)).toHaveValue("");
  expect(sent).toEqual([]);
});

test("works by keyboard alone, and keeps focus inside", async ({ page }) => {
  const sent = await openDelete(page, [done()]);
  await expect(card(page).getByRole("button")).toBeEnabled();
  await card(page).getByRole("button").focus();
  await page.keyboard.press("Enter");
  await expect(phrase(page)).toBeFocused();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    await expect(dialog(page).locator(":focus")).toHaveCount(1);
  }
  await phrase(page).focus();
  await page.keyboard.type("DELETE");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/settings\/connections$/);
  expect(sent).toHaveLength(1);
});

test("offers the export in the same dialog", async ({ page }) => {
  await openDelete(page, []);
  await openDialog(page);
  const download = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Export all data as JSON" }).click();
  expect(new URL((await download).url()).pathname).toBe("/api/data/export.json");
  await expect(dialog(page)).toBeVisible();
});

test("cannot be left or sent twice while it runs", async ({ page }) => {
  let held: Route | undefined;
  const sent = await openDelete(page, [
    (r) => {
      held = r;
    },
  ]);
  await openDialog(page);
  await phrase(page).fill("DELETE");
  await confirm(page).dblclick();
  const running = dialog(page).getByRole("button", { name: "Deleting" });
  await expect(running).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeFocused();
  await page.evaluate(() => {
    window.location.hash = "#/settings/rules";
  });
  await expect(page.locator("main h1")).toHaveText("Rules");
  await expect(dialog(page)).toBeVisible();
  await phrase(page)
    .press("Enter", { timeout: 500 })
    .catch(() => undefined);
  await expect(dialog(page)).toBeVisible();
  expect(sent).toHaveLength(1);
  await held?.fulfill({ json: { ok: true, leftLinked: [] } });
  await expect(page).toHaveURL(/#\/settings\/connections$/);
});

test("names a bank that refused, retries, and can go on without it", async ({ page }) => {
  const sent = await openDelete(page, [refused, refused, done(["Second Bank"])]);
  await openDialog(page);
  await phrase(page).fill("DELETE");
  await confirm(page).click();
  await expect(dialog(page).getByRole("listitem")).toHaveText([
    "First BankUnlinked",
    "Second BankNot unlinked",
  ]);
  await expect(dialog(page).getByRole("button", { name: "Try again" })).toHaveClass(/primary/);
  await expect(dialog(page)).toContainText(
    "Plaid keeps this bank linked, and its fee can go on. Close it at my.plaid.com.",
  );
  await dialog(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => sent.length).toBe(2);
  await dialog(page).getByRole("button", { name: "Delete without it" }).click();
  await expect(dialog(page)).toContainText("Still linked at Plaid");
  await expect(dialog(page)).toContainText("Close it at my.plaid.com.");
  expect(sent[2]).toEqual({ confirm: "DELETE", leaveLinked: ["item-2"] });
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/#\/settings\/connections$/);
});

test("says why it failed and lets the person try again", async ({ page }) => {
  const sent = await openDelete(page, [
    respond(409, { error: "The app is busy. Try again." }),
    done(),
  ]);
  await openDialog(page);
  await phrase(page).fill("DELETE");
  await confirm(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("The app is busy. Try again.");
  await confirm(page).click();
  await expect(page).toHaveURL(/#\/settings\/connections$/);
  expect(sent).toHaveLength(2);
});

test("finds out that a delete with a lost answer did finish", async ({ page }) => {
  await openDelete(page, [(r) => r.abort("connectionreset")]);
  await page.route("**/api/data/erase", (r) =>
    r.fulfill({ json: { figures: [], unfinished: false } }),
  );
  await openDialog(page);
  await phrase(page).fill("DELETE");
  await confirm(page).click();
  await expect(page).toHaveURL(/#\/settings\/connections$/);
});

test("says when the card could not load, and loads on Try again", async ({ page }) => {
  let asked = 0;
  await openLive(page, "/settings/data", {
    "GET /api/data/erase": (r) =>
      asked++ ? respond(200, { figures: [], unfinished: true })(r) : respond(500)(r),
  });
  await card(page).getByRole("button", { name: "Try again" }).click();
  await expect(card(page)).toContainText("Delete not finished");
});

test("shows a delete that stopped half way", async ({ page }) => {
  await openDelete(page, [], { unfinished: true });
  await expect(card(page)).toContainText("Delete not finished");
  await card(page).getByRole("button", { name: "Finish delete" }).click();
  await expect(dialog(page)).toBeVisible();
});

test("says them when several banks refused", async ({ page }) => {
  const two = respond(502, {
    error: "A bank refused the unlink",
    banks: [
      { itemId: "item-1", name: "First Bank" },
      { itemId: "item-2", name: "Second Bank" },
    ],
    unlinked: [],
  });
  await openDelete(page, [two]);
  await openDialog(page);
  await phrase(page).fill("DELETE");
  await confirm(page).click();
  await expect(dialog(page).getByRole("button", { name: "Delete without them" })).toBeVisible();
});

test("goes to sign in when access has expired", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  const expired = (r: Route) => r.fulfill({ status: 403, contentType: "text/html", body: "" });
  await openDelete(page, [
    async (r) => {
      await page.route("**/api/**", expired);
      await expired(r);
    },
  ]);
  await openDialog(page);
  const before = loads;
  await phrase(page).fill("DELETE");
  await confirm(page).click();
  await expect.poll(() => loads).toBeGreaterThan(before);
});
