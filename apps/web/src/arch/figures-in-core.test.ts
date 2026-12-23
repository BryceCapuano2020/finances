import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { isScanned, moneyMath } from "./moneyMath.ts";

const SRC = join(import.meta.dirname, "..");
const VIEWS = join(SRC, "../../../packages/views");

const ALLOWLIST: string[] = [];

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const scanned = () =>
  [SRC, join(VIEWS, "src"), join(VIEWS, "scripts")]
    .flatMap(sources)
    .map((path) => relative(SRC, path))
    .filter(isScanned);

const offenders = () =>
  scanned()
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
  scanned()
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
  it("scans the shared views as well as web", () => {
    expect(scanned().some((file) => file.includes("packages/views/src/"))).toBe(true);
  });

  it("has no money math in files off the allowlist", () => {
    const fresh = offenders().filter(({ file }) => !ALLOWLIST.includes(file));
    expect(
      show(fresh),
      "Move this math into packages/core and show what core returns. Web and views only lay out and format.",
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

  it("only shrinks: the allowlist stays empty", () => {
    expect(ALLOWLIST.length).toBeLessThanOrEqual(0);
  });

  it("keeps the allowlist sorted", () => {
    expect(ALLOWLIST).toEqual([...ALLOWLIST].sort());
  });

  it("lists no file in two lanes", () => {
    expect(ALLOWLIST).toEqual([...new Set(ALLOWLIST)]);
  });

  it("holds no lane files", () => {
    expect(existsSync(join(SRC, "arch", "allowlist"))).toBe(false);
  });
});
