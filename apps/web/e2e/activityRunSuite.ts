import type { ChangeBatch } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const claude = {
  kind: "agent",
  clientId: "agent1",
  name: "Claude",
  connectionId: "conn1",
} as const;
const NAME = "Close the month";

const row = (id: string, label: string) => ({
  entity: "transaction" as const,
  entityId: id,
  field: "category_id",
  before: "shopping",
  after: "groceries",
  label,
  date: "2030-12-01",
  amountCents: -1_200,
});

const runBatch = (id: string, at: string, session: string, label: string, name = NAME) =>
  ({
    id,
    at,
    actor: claude,
    connectionId: "conn1",
    sessionId: session,
    run: { id: `run-${session}`, name },
    tool: "update_transactions",
    rows: [row(`t-${id}`, label)],
  }) satisfies ChangeBatch;

const seeded = (name = NAME): ChangeBatch[] => [
  runBatch("r3", "2030-12-10T09:30:00Z", "run1", "Corner Deli", name),
  {
    id: "edit",
    at: "2030-12-10T09:20:00Z",
    actor: { kind: "user" },
    rows: [row("t-edit", "Fresh Market")],
  },
  runBatch("r2", "2030-12-10T09:10:00Z", "run1", "Noodle House", name),
  {
    id: "sync-b",
    at: "2030-12-10T09:05:00Z",
    actor: { kind: "sync", source: "plaid" },
    connectionId: "item1",
    sessionId: "sync1",
    rows: [],
    counts: { added: 3, updated: 0, removed: 0 },
  },
  runBatch("r1", "2030-12-10T09:00:00Z", "run1", "Harbor Grill", name),
  runBatch("m2", "2030-12-10T00:10:00Z", "run2", "Cafe Verde", "Pair paybacks"),
  runBatch("m1", "2030-12-09T23:50:00Z", "run2", "Bluebird Coffee", "Pair paybacks"),
  {
    id: "plain",
    at: "2030-12-09T12:00:00Z",
    actor: claude,
    connectionId: "conn1",
    sessionId: "plain1",
    tool: "update_transactions",
    rows: [row("t-plain", "Metro Transit")],
  },
];

const session = (page: Page, id: string) => page.locator(`.act-session[data-session="${id}"]`);

const open = (
  page: Page,
  batches: ChangeBatch[],
  extra: NonNullable<Parameters<typeof openLive>[2]> = {},
) =>
  openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
    ...extra,
  });

export const defineActivityRunTests = () => {
  test.use({ timezoneId: "UTC" });

  for (const size of SIZES) {
    test.describe(`agent runs in Activity at ${size.width}`, () => {
      test.use({ viewport: size });

      test("a run is one row at its newest batch, apart from the edit and the sync", async ({
        page,
      }) => {
        await open(page, seeded());
        const run = session(page, "run1");
        await expect(run).toHaveCount(1);
        await expect(run.locator(".act-batch")).toHaveCount(3);
        await expect(run.locator("h3")).toHaveText("Claude");
        await expect(run.locator(".act-run-name")).toHaveText(NAME);
        await expect(run.locator(".act-chip, .chip").first()).toContainText("3 changes");
        await expect(run.getByRole("button", { name: /^Undo session/ })).toBeVisible();
        const rows = page.locator(".act-day").first().locator(".act-list > li:not(.act-paused)");
        await expect(rows.nth(0)).toHaveAttribute("data-session", "run1");
        await expect(rows.nth(1)).toHaveClass(/act-batch/);
        await expect(rows.nth(1)).toContainText("Fresh Market");
        await expect(rows.nth(2)).toHaveClass(/act-run/);
      });

      test("a run across midnight is one row under the day of its newest batch", async ({
        page,
      }) => {
        await open(page, seeded());
        const run = session(page, "run2");
        await expect(run).toHaveCount(1);
        await expect(run.locator(".act-batch")).toHaveCount(2);
        await expect(page.locator(".act-day").first().locator(`[data-session="run2"]`)).toHaveCount(
          1,
        );
        await expect(page.locator(".act-day").nth(1).locator(`[data-session="run2"]`)).toHaveCount(
          0,
        );
      });

      test("a plain agent session shows no run name", async ({ page }) => {
        await open(page, seeded());
        const plain = session(page, "plain1");
        await expect(plain.locator("h3")).toHaveText("Claude");
        await expect(plain.locator(".act-run-name")).toHaveCount(0);
        await expect(plain).toContainText("1 change");
      });

      test("Undo session posts once to the run's session and the edit keeps its own Undo", async ({
        page,
      }) => {
        const calls: string[] = [];
        const undone = (id: string, undoes: string): ChangeBatch => ({
          id,
          at: "2030-12-10T10:00:00Z",
          actor: { kind: "user" },
          undoes,
          rows: [{ ...row(`t-${undoes}`, "x"), before: "groceries", after: "shopping" }],
        });
        const made = [undone("u3", "r3"), undone("u2", "r2"), undone("u1", "r1")];
        let done = false;
        await open(page, seeded(), {
          "GET /api/changes": (r) =>
            r.fulfill({
              json: {
                batches: done
                  ? [
                      ...made,
                      ...seeded().map((b) =>
                        ["r1", "r2", "r3"].includes(b.id)
                          ? { ...b, undoneBy: `u${b.id.slice(1)}` }
                          : b,
                      ),
                    ]
                  : seeded(),
                next: null,
              },
            }),
          "POST /api/changes/sessions/run1/undo": (r) => {
            done = true;
            calls.push(r.request().url());
            return r.fulfill({ json: { batches: made, skipped: [] } });
          },
        });
        const run = session(page, "run1");
        await run.getByRole("button", { name: /^Undo session/ }).click();
        await expect(run.locator(".act-session-head")).toContainText("Undone");
        expect(calls).toHaveLength(1);
        await expect(
          page
            .locator(".act-batch", { hasText: "Fresh Market" })
            .getByRole("button", { name: /^Undo/ }),
        ).toBeVisible();
      });

      test("a 60 character run name ellipsizes and keeps the chip and Undo on the header line", async ({
        page,
      }) => {
        await open(page, seeded("W".repeat(60)));
        const head = session(page, "run1").locator(".act-session-head");
        const name = head.locator(".act-run-name");
        const undo = head.getByRole("button", { name: /^Undo session/ });
        const [title, chip, u] = await Promise.all([
          head.locator("h3").boundingBox(),
          head.getByText("3 changes").boundingBox(),
          undo.boundingBox(),
        ]);
        const sameLine = (box: typeof u) =>
          box && title && box.y < title.y + title.height && box.y + box.height > title.y;
        expect(sameLine(u)).toBe(true);
        expect(sameLine(chip)).toBe(true);
        const clipped = await name.evaluate((el) => el.scrollWidth > el.clientWidth);
        expect(clipped).toBe(true);
        const fits = await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        );
        expect(fits).toBe(true);
        await page.screenshot({
          path: `/private/tmp/claude-501/s/004903207650/scratchpad/shots/jobs-long-${size.width}.png`,
        });
      });

      test("the run row screenshot", async ({ page }) => {
        await open(page, seeded());
        await expect(session(page, "run1")).toBeVisible();
        await page.screenshot({
          path: `/private/tmp/claude-501/s/004903207650/scratchpad/shots/jobs-run-${size.width}.png`,
          fullPage: true,
        });
      });

      test("a refused run undo says nothing changed", async ({ page }) => {
        await open(page, seeded(), {
          "POST /api/changes/sessions/run1/undo": respond(409, { error: "stale", rows: [] }),
        });
        await session(page, "run1")
          .getByRole("button", { name: /^Undo session/ })
          .click();
        await expect(page.locator(".toast")).toContainText("Nothing was undone");
      });
    });
  }

  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

  test("a run of 200 batches shows within 300 ms and Undo session goes busy within 100 ms", {
    tag: "@timing",
  }, async ({ context }) => {
    const batches = Array.from({ length: 200 }, (_, i) =>
      runBatch(
        `b${i}`,
        `2030-12-10T09:${String(59 - Math.floor(i / 4)).padStart(2, "0")}:00Z`,
        "run1",
        "Corner Deli",
      ),
    );
    const shown: number[] = [];
    const busy: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const page = await context.newPage();
      // Stamp both ends on the page clock, so test-runner round trips and
      // machine load outside the page do not count toward the span.
      await page.addInitScript(() => {
        const w = window as unknown as { answeredAt: number; shownAt: number };
        const realFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const res = await realFetch(...args);
          const req = new Request(...args);
          if (req.method === "GET" && new URL(req.url).pathname === "/api/changes") {
            w.answeredAt ||= performance.now();
          }
          return res;
        };
        new MutationObserver((_, observer) => {
          if (!document.querySelector('[data-session="run1"] .act-session-undo')) return;
          observer.disconnect();
          // Force layout so render cost counts, without waiting on a frame.
          document.body.getBoundingClientRect();
          w.shownAt = performance.now();
        }).observe(document, { childList: true, subtree: true });
      });
      await openLive(
        page,
        "/settings/activity",
        {
          "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
          "POST /api/changes/sessions/run1/undo": async (r) => {
            await new Promise((resolve) => setTimeout(resolve, 600));
            return r.fulfill({ json: { batches: [], skipped: [] } });
          },
        },
        "shifted",
      );
      const undo = session(page, "run1").getByRole("button", { name: /^Undo session/ });
      await undo.waitFor();
      shown.push(
        await page.evaluate(() => {
          const w = window as unknown as { answeredAt: number; shownAt: number };
          if (!w.answeredAt || !w.shownAt) throw new Error("page stamps not set");
          return w.shownAt - w.answeredAt;
        }),
      );
      await page.evaluate(() => {
        const button = document.querySelector<HTMLButtonElement>(".act-session-undo");
        if (!button) throw new Error("no Undo session button");
        let clicked = 0;
        button.addEventListener(
          "click",
          () => {
            clicked = performance.now();
          },
          true,
        );
        (window as unknown as { busyMs: Promise<number> }).busyMs = new Promise((resolve) => {
          new MutationObserver((_, observer) => {
            if (!button.disabled) return;
            resolve(performance.now() - clicked);
            observer.disconnect();
          }).observe(button, { attributes: true });
        });
      });
      await undo.click();
      busy.push(
        await page.evaluate(() => (window as unknown as { busyMs: Promise<number> }).busyMs),
      );
      await page.close();
    }
    expect(median(shown)).toBeLessThan(300);
    expect(median(busy)).toBeLessThan(100);
  });
};
