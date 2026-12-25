import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const row = (page: Page, name: string) =>
  page.locator("tr", { has: page.getByRole("rowheader", { name, exact: true }) });
const open = (page: Page, name: string) =>
  row(page, name).getByRole("button", { name, exact: true }).click();
const names = (page: Page) => page.locator("tbody th").allInnerTexts();
const editor = (page: Page) => page.locator(".drawer");

test.describe("categories list", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("rows are sorted by group and then name, and a new category lands in its group", async ({
    page,
  }) => {
    await openDemo(page, "/settings/categories");
    const before = await names(page);
    expect(before.indexOf("Pets")).toBeLessThan(before.indexOf("Public transit"));
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name").fill("Books");
    await page.getByLabel("Group").fill("Lifestyle");
    await page.getByRole("button", { name: "Save" }).click();
    const after = await names(page);
    expect(after.indexOf("Books")).toBeGreaterThan(after.indexOf("Shopping") - 3);
    expect(after.indexOf("Books")).toBeLessThan(after.indexOf("Public transit"));
  });

  test("a row opens its editor on click, highlights, and the list does not move", async ({
    page,
  }) => {
    await openDemo(page, "/settings/categories");
    const gym = row(page, "Gym");
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    const top = (await gym.boundingBox())?.y;
    await row(page, "Pets").click();
    await expect(editor(page)).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue("Pets");
    await expect(page.getByLabel("Name")).toBeFocused();
    await expect(row(page, "Pets")).toHaveClass(/\bon\b/);
    expect((await gym.boundingBox())?.y).toBe(top);
  });

  test("hovering a row highlights it", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const idle = await row(page, "Gym").evaluate((e) => getComputedStyle(e).backgroundColor);
    await row(page, "Gym").hover();
    const hover = await row(page, "Gym").evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(hover).not.toBe(idle);
  });

  test("Escape closes the editor and focus returns to the row", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Gym");
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await expect(row(page, "Gym").getByRole("button", { name: "Gym", exact: true })).toBeFocused();
  });

  test("Save and Cancel return focus to where the editor opened", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const add = page.getByRole("button", { name: "Add category" });
    await add.click();
    await expect(page.getByLabel("Name")).toBeFocused();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(add).toBeFocused();
    await open(page, "Gym");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(row(page, "Gym").getByRole("button", { name: "Gym", exact: true })).toBeFocused();
  });

  test("the heading has no extra card title and rows show icons, hidden marker and counts", async ({
    page,
  }) => {
    await openDemo(page, "/settings/categories");
    await expect(page.getByRole("heading", { name: "All categories" })).toHaveCount(0);
    await expect(row(page, "Gym").locator("svg").first()).toBeVisible();
    await expect(row(page, "Groceries").locator(".roll svg")).toBeVisible();
    await expect(row(page, "Groceries").locator(".count")).not.toHaveText("0");
    await open(page, "Pets");
    await page.getByText("Hide", { exact: true }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("tr", { hasText: "Pets" })).toContainText("Hidden");
  });

  test("renaming a category keeps its icon", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const icon = row(page, "Groceries").locator("svg").first();
    const before = await icon.getAttribute("class");
    await open(page, "Groceries");
    await page.getByLabel("Name").fill("Supermarket");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(row(page, "Supermarket").locator("svg").first()).toHaveAttribute(
      "class",
      before ?? "",
    );
  });
});

test.describe("category rules", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("income and transfer categories have no budget type or rollover", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Rent");
    await expect(page.getByRole("switch", { name: "Rollover" })).toBeVisible();
    await pick(editor(page), "Type", "Income");
    await expect(editor(page).getByRole("button", { name: /^Budget type/ })).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Rollover" })).toHaveCount(0);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(row(page, "Rent").locator(".kind")).toHaveText("Income");
    await expect(row(page, "Rent").locator(".var")).toHaveText("");
  });

  test("an expense always has a budget type", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Paychecks");
    await pick(editor(page), "Type", "Expense");
    await expect(editor(page).getByRole("button", { name: /^Budget type/ })).toContainText("Flex");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(row(page, "Paychecks").locator(".var")).toHaveText("Flex");
  });

  test("a name already used in the group is refused, ignoring case and spaces", async ({
    page,
  }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name").fill("  groceries ");
    await page.getByLabel("Group").fill("food");
    await expect(editor(page)).toContainText("Already in Food");
    await expect(page.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Name")).toHaveAttribute("aria-describedby", "category-taken");
    await expect(page.locator("#category-taken")).toHaveText("Already in Food");
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await page.getByLabel("Group").fill("Home");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("a group typed in another case reuses the existing group", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name").fill("Snacks");
    await page.getByLabel("Group").fill("food");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(row(page, "Snacks").locator(".group")).toHaveText("Food");
  });

  test("the name field has a length limit", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name").fill("x".repeat(120));
    await expect(page.getByLabel("Name")).toHaveValue("x".repeat(40));
  });

  test("the toggles use the purple switch", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Groceries");
    await expect(editor(page).locator(".switch-track")).toHaveCount(2);
    await expect(editor(page).locator('input[type="checkbox"]:not([role="switch"])')).toHaveCount(
      0,
    );
  });

  test("leaving a changed editor discards with an Undo that brings it back", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Rent");
    await page.getByLabel("Name").fill("Rent and fees");
    await open(page, "Gym");
    await expect(page.getByLabel("Name")).toHaveValue("Gym");
    await expect(page.locator(".toast")).toContainText("Discarded changes to Rent");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByLabel("Name")).toHaveValue("Rent and fees");
  });

  test("an unchanged editor closes without a toast", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Rent");
    await open(page, "Gym");
    await expect(page.locator(".toast")).toHaveCount(0);
  });
});

test.describe("category merge", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("merging moves the transactions and Undo restores the category", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const shopping = Number(await row(page, "Shopping").locator(".count").innerText());
    const pets = Number(await row(page, "Pets").locator(".count").innerText());
    await open(page, "Pets");
    await pick(editor(page), "Merge into", "Shopping");
    await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
    await expect(row(page, "Pets")).toHaveCount(0);
    await expect(row(page, "Shopping").locator(".count")).toHaveText(String(shopping + pets));
    await expect(page.locator(".toast")).toContainText("Merged Pets into Shopping");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(row(page, "Pets").locator(".count")).toHaveText(String(pets));
    await expect(row(page, "Shopping").locator(".count")).toHaveText(String(shopping));
  });

  test("a merged category disappears from the transaction category menu", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Pets");
    await pick(editor(page), "Merge into", "Shopping");
    await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
    await page.goto("/?demo#/spending/transactions");
    await page.locator("main h1").waitFor();
    await expect(page.getByText("Pets", { exact: true })).toHaveCount(0);
  });

  test("a live merge posts after the undo window and not when undone", async ({ page }) => {
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/merge")) posts.push(r.postData() ?? "");
    });
    await openLive(page, "/settings/categories", {
      "POST /api/categories/pets/merge": respond(200, { ok: true }),
    });
    await page.locator("main h1").waitFor();
    await open(page, "Pets");
    await pick(editor(page), "Merge into", "Shopping");
    await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await page.clock.fastForward(8000);
    expect(posts).toHaveLength(0);
    await open(page, "Pets");
    await pick(editor(page), "Merge into", "Shopping");
    await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
    await page.clock.fastForward(8000);
    await expect.poll(() => posts.length).toBe(1);
    expect(JSON.parse(posts[0] ?? "{}")).toEqual({ intoId: "shopping" });
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    const mergePets = async (page: Page) => {
      const posts: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && r.url().includes("/merge")) posts.push(r.url());
      });
      await openLive(page, "/settings/categories", {
        "POST /api/categories/pets/merge": respond(200, { ok: true }),
      });
      await open(page, "Pets");
      await pick(editor(page), "Merge into", "Shopping");
      // The toast lands over the Merge button, under a pointer that has not moved. It slides up
      // 12px into place and its top is close to the button's centre, so click low on the button:
      // a pointer the toast only reaches once it settles may never count as hovering it.
      await editor(page)
        .getByRole("button", { name: "Merge", exact: true })
        .click({ position: { x: 32, y: 40 } });
      await expect(editor(page)).toHaveCount(0);
      await expect(page.locator(".toast:hover")).toBeVisible();
      return posts;
    };

    test("a merge is sent when the toast appears under a resting pointer", async ({ page }) => {
      const posts = await mergePets(page);
      await page.clock.fastForward(11_000);
      await expect.poll(() => posts.length).toBe(1);
      await expect(page.locator(".toast")).toHaveCount(0);
      expect(posts).toHaveLength(1);
    });

    test("moving the pointer on the toast holds the merge until it leaves", async ({ page }) => {
      const posts = await mergePets(page);
      await page.locator(".toast > span").hover();
      await page.clock.fastForward(11_000);
      await expect(page.locator(".toast")).toBeVisible();
      expect(posts).toHaveLength(0);
      await page.mouse.move(5, 5);
      await page.clock.fastForward(11_000);
      await expect.poll(() => posts.length).toBe(1);
    });
  });
});

for (const [width, height] of [
  [1024, 768],
  [375, 812],
]) {
  test.describe(`categories at ${width}`, () => {
    test.use({ viewport: { width, height } });

    test("a long name stays inside the row and the page does not scroll sideways", async ({
      page,
    }) => {
      await openDemo(page, "/settings/categories");
      await page.getByRole("button", { name: "Add category" }).click();
      await page.getByLabel("Name").fill("Reimbursable".repeat(3));
      await page.getByLabel("Group").fill("Lifestyle");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(editor(page)).toHaveCount(0);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const scroller = await page.locator(".scroll").evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(scroller).toBeLessThanOrEqual(0);
    });

    test("opening a row far down shows the editor in view", async ({ page }) => {
      await openDemo(page, "/settings/categories");
      await row(page, "Security deposit").scrollIntoViewIfNeeded();
      await open(page, "Security deposit");
      await expect(editor(page)).toBeInViewport();
      await expect(page.getByLabel("Name")).toBeInViewport();
    });
  });
}
