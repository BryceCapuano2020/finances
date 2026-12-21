import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

const RUNS = 20;
const NETWORK_MS = 150;

test.skip(!process.env.MEASURE, "run with MEASURE=1 to time the plan cell");
test.use({ timezoneId: "UTC" });

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

test("plan cell paints the new value before the write ends", { tag: "@timing" }, async ({
  page,
}) => {
  await openLive(page, "/budget");
  await page.route("**/api/budget/**", async (route) => {
    await new Promise((r) => setTimeout(r, NETWORK_MS));
    return route.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.locator("main h1").waitFor();
  const cell = page.getByRole("button", { name: "Edit plan for Streaming" });
  const paints: number[] = [];
  for (let round = 0; round < RUNS; round++) {
    await cell.click();
    const input = page.getByRole("textbox", { name: /^Plan for/ });
    await input.fill(String(500 + round));
    const ms = await page.evaluate(
      (value) =>
        new Promise<number>((resolve) => {
          const t0 = performance.now();
          const field = document.querySelector<HTMLInputElement>("input.plan-input");
          const watch = () => {
            const button = document.querySelector('button[aria-label="Edit plan for Streaming"]');
            if (button?.textContent?.includes(value)) {
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve(performance.now() - t0)),
              );
            } else requestAnimationFrame(watch);
          };
          field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          watch();
        }),
      String(500 + round),
    );
    paints.push(ms);
    await expect(input).toHaveCount(0);
    await page.waitForTimeout(300);
  }
  console.log(
    `PLAN CELL paint median ${Math.round(median(paints))} max ${Math.round(Math.max(...paints))} runs ${paints.length}`,
  );
});
