import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import * as budget from "./allowlist/budget.ts";
import { FILES as cashFlowFiles, MAX as cashFlowMax } from "./allowlist/cash-flow.ts";
import * as objects from "./allowlist/objects.ts";
import * as settings from "./allowlist/settings.ts";
import { FILES as spendingHeroFiles, MAX as spendingHeroMax } from "./allowlist/spending-hero.ts";
import * as transactions from "./allowlist/transactions.ts";
import * as wealth from "./allowlist/wealth.ts";
import * as year from "./allowlist/year.ts";
import { isScanned, moneyMath } from "./moneyMath.ts";

const SRC = join(import.meta.dirname, "..");

const LANES = {
  budget: budget,
  transactions: transactions,
  objects: objects,
  wealth: wealth,
  year: year,
  settings: settings,
  "spending-hero": { FILES: spendingHeroFiles, MAX: spendingHeroMax },
  "cash-flow": { FILES: cashFlowFiles, MAX: cashFlowMax },
};

const ALLOWLIST: string[] = Object.values(LANES).flatMap((lane) => lane.FILES);

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const offenders = () =>
  sources(SRC)
    .map((path) => relative(SRC, path))
    .filter(isScanned)
    .map((file) => ({ file, hits: moneyMath(readFileSync(join(SRC, file), "utf8")) }))
    .filter(({ hits }) => hits.length > 0);

const CENTS_WORD = /cents/i;

const minMaxOverCents = (source: string): { line: number; text: string }[] => {
  const hits: { line: number; text: string }[] = [];
  for (const m of source.matchAll(/Math\.(?:max|min)\(/g)) {
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (; end < source.length; end++) {
      if (source[end] === "(") depth++;
      if (source[end] === ")" && --depth === 0) break;
    }
    if (!CENTS_WORD.test(source.slice(m.index, end))) continue;
    const line = source.slice(0, m.index).split("\n").length;
    hits.push({ line, text: (source.split("\n")[line - 1] ?? "").trim() });
  }
  return hits;
};

const minMaxOffenders = () =>
  sources(SRC)
    .map((path) => relative(SRC, path))
    .filter(isScanned)
    .filter((file) => !ALLOWLIST.includes(file))
    .flatMap((file) =>
      minMaxOverCents(readFileSync(join(SRC, file), "utf8")).map(
        (h) => `${file}:${h.line} ${h.text}`,
      ),
    );

const show = (list: ReturnType<typeof offenders>) =>
  list
    .map(
      ({ file, hits }) =>
        `${file}\n${hits.map((h) => `  ${h.line} [${h.rule}] ${h.text}`).join("\n")}`,
    )
    .join("\n");

describe("figures come from core", () => {
  it("has no money math in files off the allowlist", () => {
    const fresh = offenders().filter(({ file }) => !ALLOWLIST.includes(file));
    expect(
      show(fresh),
      "Move this math into packages/core and show what core returns. Web only lays out and formats.",
    ).toBe("");
  });

  it("has no Math.max or Math.min over cents in files off the allowlist", () => {
    expect(minMaxOffenders(), "Compare cents in packages/core and show what core returns.").toEqual(
      [],
    );
  });

  it("drops files from the allowlist once they are clean", () => {
    const dirty = new Set(offenders().map(({ file }) => file));
    const stale = ALLOWLIST.filter((file) => !dirty.has(file));
    expect(stale, "These files no longer have money math. Remove them from ALLOWLIST.").toEqual([]);
  });

  it("only shrinks: growing a lane means raising its MAX in the same diff", () => {
    for (const [name, lane] of Object.entries(LANES)) {
      expect(lane.FILES.length, name).toBeLessThanOrEqual(lane.MAX);
    }
  });

  it("keeps the allowlist sorted", () => {
    for (const [name, lane] of Object.entries(LANES)) {
      expect(lane.FILES, name).toEqual([...lane.FILES].sort());
    }
  });

  it("lists no file in two lanes", () => {
    expect(ALLOWLIST).toEqual([...new Set(ALLOWLIST)]);
  });

  it("holds exactly the lane files", () => {
    const found = readdirSync(join(SRC, "arch", "allowlist")).sort();
    expect(found).toEqual(
      Object.keys(LANES)
        .map((name) => `${name}.ts`)
        .sort(),
    );
  });
});
