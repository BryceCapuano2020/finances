import { type CDPSession, type Page, test } from "@playwright/test";
import { serve } from "./liveApi.ts";

const RUNS = 4;
const NETWORK_MS = 150;

type Scenario = "demo" | "api" | "api-150ms";

interface Sample {
  label: string;
  paintMs: number;
  commits: number;
  busyMs: number;
}

const probe = () => {
  const w = window as unknown as Record<string, unknown>;
  const samples: unknown[] = [];
  let commits = 0;
  let armed: { label: string; t0: number; title: string; commits: number } | null = null;
  w.__samples = samples;
  w.__arm = (label: string) => {
    armed = {
      label,
      t0: performance.now(),
      title: document.querySelector(".rv-card h2")?.textContent ?? "",
      commits,
    };
  };
  w.__commits = () => commits;
  (w as { __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
    onScheduleFiberRoot: () => {},
    onCommitFiberUnmount: () => {},
    onCommitFiberRoot: () => {
      commits++;
    },
  };
  const observer = new MutationObserver(() => {
    if (!armed) return;
    const now = document.querySelector(".rv-card h2")?.textContent ?? "";
    if (now === armed.title) return;
    const taken = armed;
    armed = null;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        samples.push({
          label: taken.label,
          paintMs: performance.now() - taken.t0,
          commits: commits - taken.commits,
        }),
      ),
    );
  });
  document.addEventListener("DOMContentLoaded", () =>
    observer.observe(document.body, { subtree: true, childList: true, characterData: true }),
  );
};

const sessions = new WeakMap<Page, Promise<CDPSession>>();

const busy = async (page: Page): Promise<number> => {
  if (!sessions.has(page)) {
    sessions.set(
      page,
      page
        .context()
        .newCDPSession(page)
        .then(async (cdp) => {
          await cdp.send("Performance.enable");
          return cdp;
        }),
    );
  }
  const cdp = await (sessions.get(page) as Promise<CDPSession>);
  const { metrics } = await cdp.send("Performance.getMetrics");
  return metrics.find((m) => m.name === "TaskDuration")?.value ?? 0;
};

const hasCategory = (page: Page) => page.locator(".rv-card .rv-pick.on").count();

const measure = async (
  page: Page,
  label: string,
  press: () => Promise<unknown>,
): Promise<Sample> => {
  const before = await busy(page);
  const seen = await page.evaluate(
    () => (window as unknown as { __samples: unknown[] }).__samples.length,
  );
  await page.evaluate((l) => (window as unknown as { __arm(l: string): void }).__arm(l), label);
  await press();
  await page.waitForFunction(
    (n) => (window as unknown as { __samples: unknown[] }).__samples.length > n,
    seen,
    { timeout: 4000 },
  );
  await page.waitForTimeout(400);
  const all = await page.evaluate(() => (window as unknown as { __samples: Sample[] }).__samples);
  const sample = all[seen] as Sample;
  return { ...sample, busyMs: ((await busy(page)) - before) * 1000 };
};

const advanceTo = async (page: Page, ready: () => Promise<boolean>) => {
  for (let i = 0; i < 40 && !(await ready()); i++) await page.keyboard.press("j");
};

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

const run = async (page: Page, scenario: Scenario): Promise<Sample[]> => {
  await page.addInitScript(probe);
  const url = scenario === "demo" ? "/?demo#/review" : "/#/review";
  await page.route("**/api/**", async (route, request) => {
    const method = request.method();
    if (method === "GET") return serve(route);
    if (scenario === "api-150ms") await new Promise((r) => setTimeout(r, NETWORK_MS));
    const isRule = request.url().endsWith("/api/rules") && method === "POST";
    const body = isRule ? { id: `rule-${Date.now()}`, ...request.postDataJSON() } : {};
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  const out: Sample[] = [];
  const key = (k: string) => () => page.keyboard.press(k);
  for (let i = 0; i < RUNS; i++) {
    await page.goto("about:blank");
    await page.goto(url);
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await page.locator(".rv-card h2").waitFor();
    out.push(await measure(page, "next", key("j")));
    out.push(await measure(page, "confirm", key("e")));
    out.push(await measure(page, "pick", key("1")));
    out.push(await measure(page, "exclude", key("x")));
    await advanceTo(page, async () => (await hasCategory(page)) > 0);
    out.push(await measure(page, "rule", key("r")));
  }
  return out;
};

test.skip(!process.env.MEASURE, "run with MEASURE=1 to time the Review queue");
test.describe.configure({ mode: "serial" });

for (const scenario of ["demo", "api", "api-150ms"] as const) {
  test(`review speed ${scenario}`, { tag: "@timing" }, async ({ page }) => {
    const samples = await run(page, scenario);
    const rows = ["next", "confirm", "pick", "exclude", "rule"].map((label) => {
      const mine = samples.filter((s) => s.label === label);
      return {
        action: label,
        paintMedianMs: Math.round(median(mine.map((s) => s.paintMs))),
        paintMaxMs: Math.round(Math.max(...mine.map((s) => s.paintMs))),
        commitsMedian: median(mine.map((s) => s.commits)),
        busyMedianMs: Math.round(median(mine.map((s) => s.busyMs))),
        n: mine.length,
      };
    });
    console.log(`\nSCENARIO ${scenario}`);
    console.table(rows);
  });
}
