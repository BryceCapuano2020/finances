import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

interface Band {
  title: string;
  x: number;
  y: number;
}

const bandTaps = (page: Page): Promise<Band[]> =>
  page.locator(".sankey").evaluate((svg: SVGSVGElement) => {
    const nameOf = (id: string) =>
      (
        svg.querySelector(`.sankey-node[data-id="${id}"]`)?.getAttribute("aria-label") ?? id
      ).replace(/ \S+$/, "");
    const drawn = [
      ...svg.querySelectorAll<SVGGraphicsElement>(".sankey-node text, .sankey-node rect"),
    ]
      .filter((el) => el.getAttribute("fill") !== "transparent")
      .map((el) => el.getBBox());
    const clearance = (x: number, y: number) =>
      Math.min(
        ...drawn.map((b) =>
          Math.hypot(
            x < b.x ? b.x - x : x > b.x + b.width ? x - b.x - b.width : 0,
            y < b.y ? b.y - y : y > b.y + b.height ? y - b.y - b.height : 0,
          ),
        ),
      );
    const paths = [...svg.querySelectorAll<SVGPathElement>(".sankey-link")];
    const gap = (path: SVGPathElement, at: DOMPoint) => {
      for (let d = 0; d <= 6; d += 0.25)
        if (
          path.isPointInFill(new DOMPoint(at.x, at.y - d)) ||
          path.isPointInFill(new DOMPoint(at.x, at.y + d))
        )
          return d;
      return Number.POSITIVE_INFINITY;
    };
    const closest = (path: SVGPathElement, at: DOMPoint) =>
      paths.every((other) => other === path || gap(other, at) > gap(path, at));
    const ctm = svg.getScreenCTM() ?? new DOMMatrix();
    const pixel = (x: number, y: number) => {
      const screen = new DOMPoint(x, y).matrixTransform(ctm);
      return new DOMPoint(Math.floor(screen.x), Math.floor(screen.y));
    };
    return paths.map((path) => {
      const box = path.getBBox();
      let best = { at: pixel(box.x + box.width / 2, box.y + box.height / 2), room: -1 };
      for (let x = box.x + 2; x <= box.x + box.width - 2; x += 4) {
        const ys: number[] = [];
        for (let y = box.y; y <= box.y + box.height; y += 0.5)
          if (path.isPointInFill(new DOMPoint(x, y))) ys.push(y);
        if (!ys.length) continue;
        const middle = pixel(x, (ys[0] + (ys.at(-1) ?? ys[0])) / 2);
        for (const dy of [0, 1, -1]) {
          const at = new DOMPoint(middle.x, middle.y + dy);
          const inside = at.matrixTransform(ctm.inverse());
          const room = clearance(inside.x, inside.y);
          if (room > best.room && closest(path, inside)) best = { at, room };
        }
      }
      return {
        title: `${nameOf(path.dataset.source ?? "")} to ${nameOf(path.dataset.target ?? "")}`,
        x: best.at.x,
        y: best.at.y,
      };
    });
  });

export const defineSankeyBandTests = (engine: "chromium" | "webkit") => {
  for (const width of [390, 375]) {
    test.describe(`sankey bands on a ${width} px phone in ${engine}`, () => {
      test.use({
        viewport: { width, height: 844 },
        hasTouch: true,
        isMobile: engine === "chromium",
      });

      test("a tap on a label opens its group and a tap on a band leaves it shut", async ({
        page,
      }) => {
        await openDemo(page, "/spending?view=cashflow");
        await page.getByRole("button", { name: "Groups", exact: true }).click();
        const housing = page.locator('.sankey-node[data-id="group:Housing"]');
        const band = (await bandTaps(page)).find((b) => b.title === "Money in to Housing");
        expect(band).toBeDefined();
        await page.touchscreen.tap(band?.x ?? 0, band?.y ?? 0);
        await expect(page.getByRole("tooltip").locator("b")).toHaveText("Money in to Housing");
        await expect(housing).toHaveAttribute("aria-expanded", "false");
        const name = housing.locator("text").first();
        const box = await name.boundingBox();
        await page.touchscreen.tap((box?.x ?? 0) + 4, (box?.y ?? 0) + (box?.height ?? 0) / 2);
        await expect(housing).toHaveAttribute("aria-expanded", "true");
      });

      test("a tap in the middle of Paychecks to Money in opens that band", async ({ page }) => {
        await openDemo(page, "/spending?view=cashflow");
        const band = page.locator('.sankey-link[data-source="inc:paycheck"]');
        await band.scrollIntoViewIfNeeded();
        const middle = await band.evaluate((path: SVGPathElement) => {
          const box = path.getBBox();
          const x = box.x + box.width / 2;
          const ys: number[] = [];
          for (let y = box.y; y <= box.y + box.height; y += 1)
            if (path.isPointInFill(new DOMPoint(x, y))) ys.push(y);
          const at = new DOMPoint(x, (ys[0] + (ys.at(-1) ?? ys[0])) / 2);
          return at.matrixTransform(path.ownerSVGElement?.getScreenCTM() ?? undefined);
        });
        await page.touchscreen.tap(middle.x, middle.y);
        await expect(page.getByRole("tooltip").locator("b")).toHaveText("Paychecks to Money in");
      });

      for (const level of ["Groups", "Categories"]) {
        test(`every band opens its own tip on tap, by ${level}`, async ({ page }) => {
          const open = async () => {
            await openDemo(page, "/spending?view=cashflow");
            await page.getByRole("button", { name: level, exact: true }).click();
            await page.locator(".sankey-link").first().waitFor();
            await page.locator(".sankey").scrollIntoViewIfNeeded();
          };
          await open();
          const count = await page.locator(".sankey-link").count();
          expect(count).toBeGreaterThan(0);
          const missed: string[] = [];
          for (let i = 0; i < count; i++) {
            const band = (await bandTaps(page))[i];
            await page.touchscreen.tap(band.x, band.y);
            const title = await page
              .getByRole("tooltip")
              .locator("b")
              .innerText({ timeout: 1000 })
              .catch(() => "");
            if (title !== band.title) missed.push(`${band.title}: got "${title}"`);
            await open();
          }
          expect(missed).toEqual([]);
        });
      }
    });
  }
};
