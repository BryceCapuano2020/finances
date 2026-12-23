import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Snapshot } from "@finances/core";
import { test } from "vitest";
import { bundle } from "../build.ts";
import { account, category, household, row } from "./household.ts";

const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";
const TODAY = "2030-12-20";
const ROWS = 2800;
const REPEATS = 10;

const pad = (n: number) => String(n).padStart(2, "0");
const day = (i: number) => {
  const date = new Date(Date.UTC(2030, 0, 1 + Math.floor((i * 353) / ROWS)));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

const year = (): Snapshot => {
  const accounts = ["cash", "credit", "credit", "investment", "loan", "cash"].map((type, i) =>
    account(`a${i}`, { type: type as never, name: `Sample ${type} ${i}` }),
  );
  const categories = Array.from({ length: 25 }, (_, i) =>
    category(`c${i}`, {
      name: `Category ${i}`,
      group: `Group ${i % 5}`,
      kind: i === 0 ? "income" : i === 1 ? "transfer" : "expense",
      variability: i < 2 ? null : i % 4 === 0 ? "fixed" : "flexible",
    }),
  );
  return household({
    asOf: TODAY,
    accounts,
    categories,
    transactions: Array.from({ length: ROWS }, (_, i) =>
      row(`t${i}`, {
        accountId: `a${i % 3}`,
        date: day(i),
        amountCents: i % 40 === 0 ? 100_000 : -(500 + ((i * 137) % 9000)),
        merchant: `Shop ${i % 90}`,
        rawDescription: `SHOP ${i % 90} 0000`,
        categoryId: i % 40 === 0 ? "c0" : `c${2 + (i % 23)}`,
        reviewed: i < ROWS - 120,
      }),
    ),
    budget: categories.slice(2).flatMap((c) =>
      Array.from({ length: 12 }, (_, m) => ({
        month: `2030-${pad(m + 1)}`,
        categoryId: c.id,
        plannedCents: 40_000,
        rolloverCents: 0,
      })),
    ),
  });
};

const PERIODS = {
  month: { kind: "month", start: "2030-12-01", end: "2030-12-31" },
  year: { kind: "year", start: "2030-01-01", end: "2030-12-31" },
};
const VIEWS: [string, string, object][] = [
  ["transactions, month", "transactions", { period: PERIODS.month }],
  ["transactions, year", "transactions", { period: PERIODS.year }],
  ["overview", "overview", { period: PERIODS.month }],
  ["review", "review", {}],
  ["budget", "budget", { period: PERIODS.month }],
  ["wealth", "wealth", {}],
];

test.skipIf(process.env.MEASURE !== "1")(
  "@timing a synthetic year in jsc",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "bridge-measure-"));
    writeFileSync(join(dir, "shared.js"), await bundle());
    const text = JSON.stringify(year());
    writeFileSync(join(dir, "year.json"), text);

    const cpuMs = (body: string): number => {
      const script = join(dir, "run.js");
      writeFileSync(
        script,
        `load(${JSON.stringify(join(dir, "shared.js"))});
  const text = read(${JSON.stringify(join(dir, "year.json"))});
  const today = ${JSON.stringify(TODAY)};
  const ok = (answer) => { if (answer.startsWith('{"error"')) throw new Error(answer); return answer; };
  const toggle = (i) => ok(Finances.edit("review", JSON.stringify({ id: "t2799", reviewed: i % 2 === 0 })));
  ${body}`,
      );
      const samples = Array.from({ length: 3 }, () => {
        const run = spawnSync("/usr/bin/time", ["-p", JSC, "--useJIT=0", script], {
          encoding: "utf8",
        });
        if (run.status !== 0) throw new Error(run.stdout + run.stderr);
        const seconds = (key: string) =>
          Number(run.stderr.match(new RegExp(`${key}\\s+([\\d.]+)`))?.[1]);
        return (seconds("user") + seconds("sys")) * 1000;
      });
      return samples.sort((a, b) => a - b)[1] as number;
    };

    const times = (body: string) => `for (let i = 0; i < ${REPEATS}; i++) { ${body} }`;
    const opened = "Finances.open(text, today);";
    const each = (before: string, body: string) =>
      Math.round((cpuMs(`${before}\n${times(body)}`) - cpuMs(before)) / REPEATS);

    const out: Record<string, number> = {
      open: each("", "ok(Finances.open(text, today));"),
      edit: each(opened, "toggle(i);"),
      "confirm and text to cache": each(
        `${opened}\n${times("toggle(i);")}`,
        "ok(Finances.text());",
      ),
    };
    for (const [label, name, params] of VIEWS) {
      const ask = `ok(Finances.view(${JSON.stringify(name)}, ${JSON.stringify(JSON.stringify(params))}));`;
      out[`${label}: first view`] = Math.round(cpuMs(`${opened}\n${ask}`) - cpuMs(opened));
      out[`${label}: view after an edit`] =
        each(`${opened}\n${ask}`, `toggle(i); ${ask}`) - (out.edit ?? 0);
    }
    const version = execFileSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).trim();
    console.log(
      `${ROWS} rows, ${Math.round(text.length / 1024)} kB, jsc --useJIT=0, processor ms, macOS ${version}`,
    );
    console.table(out);
    rmSync(dir, { recursive: true, force: true });
  },
  600_000,
);
