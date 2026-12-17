import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const TAPPABLE = "button.chip, .chip button, .chip-delete, .rv-pick";

const highlights = (page: Page) =>
  page
    .locator(TAPPABLE)
    .evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).getPropertyValue("-webkit-tap-highlight-color")),
    );

const ROOMS: Record<string, (page: Page) => Promise<void>> = {
  "/spending/transactions": async () => {},
  "/review": async (page) => {
    for (let i = 0; i < 5 && (await page.locator(TAPPABLE).count()) === 0; i++)
      await page.keyboard.press("j");
  },
};

for (const [route, reach] of Object.entries(ROOMS)) {
  test(`tappable chips on ${route} show no browser tap highlight`, async ({ page }) => {
    await openDemo(page, route);
    await reach(page);
    const colors = await highlights(page);
    expect(colors.length).toBeGreaterThan(0);
    expect(new Set(colors)).toEqual(new Set(["rgba(0, 0, 0, 0)"]));
  });
}

test("a saved-filter chip still looks pressed while held and when on", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const chip = page.locator(".chips .chip-group > .chip").first();
  const look = () =>
    chip.evaluate(async (el) => {
      const group = el.parentElement as Element;
      await Promise.all(group.getAnimations().map((a) => a.finished));
      const style = getComputedStyle(group);
      return `${style.transform} ${style.backgroundColor}`;
    });
  const box = await chip.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 8, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  const off = await look();
  await page.mouse.down();
  await expect.poll(look).not.toBe(off);
  await page.mouse.up();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  await expect.poll(look).not.toBe(off);
});

test("a saved filter is one pill: the whole group fills at rest, held and on", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const group = page.locator(".chips .chip-group").first();
  const name = group.getByRole("button", { name: "Big charges", exact: true });
  const del = group.getByRole("button", { name: "Delete filter Big charges" });
  const fills = () =>
    Promise.all(
      [group, name, del].map((l) => l.evaluate((el) => getComputedStyle(el).backgroundColor)),
    );
  const clear = "rgba(0, 0, 0, 0)";
  const onePill = async () => {
    const [g, n, d] = await fills();
    expect(g).not.toBe(clear);
    expect([n, d]).toEqual([clear, clear]);
    return g;
  };
  const rest = await onePill();
  const box = await name.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 8, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  await page.mouse.down();
  await expect.poll(async () => (await fills())[0]).not.toBe(rest);
  const held = await onePill();
  await page.mouse.up();
  await expect(name).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  await expect.poll(async () => (await fills())[0]).not.toBe(held);
  expect(await onePill()).not.toBe(rest);
});
