import { chromium, test, webkit } from "@playwright/test";
import { coldLoad, DESKTOP, median, PHONE, ROOMS, type Room, warmLoad } from "./firstLoad.ts";

const RUNS = Number(process.env.RUNS ?? 10);

test.skip(!process.env.MEASURE, "run with MEASURE=1 to time first load");
test.setTimeout(3_600_000);

test("first load to the first figure, median of runs", { tag: "@timing" }, async ({ baseURL }) => {
  const lines: string[] = [];
  for (const [engine, type] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ] as const) {
    const browser = await type.launch();
    for (const profile of [DESKTOP, PHONE]) {
      for (const room of Object.keys(ROOMS) as Room[]) {
        for (const [cache, run] of [
          ["cold", coldLoad],
          ["warm", warmLoad],
        ] as const) {
          const times: number[] = [];
          for (let i = 0; i < RUNS; i++)
            times.push(await run(browser, profile, engine, baseURL ?? "", room));
          const line = `FIRSTLOAD ${engine} ${profile.name} ${room} ${cache} median ${Math.round(median(times))} ms`;
          console.log(line);
          lines.push(line);
        }
      }
    }
    await browser.close();
  }
  console.log(lines.join("\n"));
});
