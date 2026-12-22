import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repo = resolve(import.meta.dirname, "../../../..");

const GUESS =
  /\b(detect|infer|guess)\w*(Cadence|Recurring|Paychecks?|Bills?)\b|\bcadence(Of|From)(Dates|Gaps?|History)\b|\bmonthlyBills\b/i;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory())
      return ["node_modules", "dist", "schedule"].includes(item.name) ? [] : sources(path);
    return /\.tsx?$/.test(item.name) && !/\.test\./.test(item.name) ? [path] : [];
  });

describe("cadence", () => {
  it("is guessed only inside the schedule module", () => {
    const guessing = ["apps/api/src", "apps/web/src", "packages/core/src", "packages/bridge/src"]
      .flatMap((top) => sources(join(repo, top)))
      .filter((file) => GUESS.test(readFileSync(file, "utf8")))
      .map((file) => relative(repo, file));
    expect(guessing).toEqual([]);
  });
});
