import { describe, expect, it } from "vitest";
import { count, read, sourceFiles } from "./scan.ts";

const FORMATTERS = /^(packages\/core\/src\/money[^/]*\.ts|apps\/web\/src\/lib\/format\.ts)$/;

const MONEY_TEXT = [
  /Intl\.NumberFormat/g,
  /\.toFixed\(/g,
  /\.toLocaleString\(\s*(?:["'][^"']*["']\s*)?\)/g,
  /\.toLocaleString\([^)]*currency/g,
  /\$\$\{/g,
  /["']\$["']\s*\+/g,
];

const CORE_FORMATTER =
  /import\s*\{[^}]*\bformat(?:Cents|Dollars|Signed|Net)\b[^}]*\}\s*from\s*"@finances\/core"/g;

const BURN_DOWN: Record<string, number> = {
  "apps/web/src/charts/path.ts": 4,
  "apps/web/src/lib/moneyInput.ts": 1,
};

const SHOW_CENTS_BURN_DOWN: Record<string, number> = {
  "apps/web/src/lib/moneyInput.ts": 1,
};

const moneyText = (text: string) => MONEY_TEXT.reduce((n, p) => n + count(text, p), 0);

const tally = (files: string[], measure: (text: string) => number) =>
  Object.fromEntries(files.map((f) => [f, measure(read(f))] as const).filter(([, n]) => n > 0));

const DOLLAR = "$";

describe("money goes through one formatter", () => {
  it("spots hand-made money text", () => {
    expect(moneyText("(cents / 100).toFixed(2)")).toBe(1);
    expect(moneyText('new Intl.NumberFormat("en-US", { style: "currency" })')).toBe(1);
    expect(moneyText('n.toLocaleString("en-US")')).toBe(1);
    expect(moneyText('d.toLocaleString("en-US", { month: "long" })')).toBe(0);
    expect(moneyText(`\`${DOLLAR}${DOLLAR}{dollars}\``)).toBe(1);
    expect(moneyText(`"${DOLLAR}" + dollars`)).toBe(1);
  });

  it("formats money only in money.ts and the web wrapper", () => {
    const files = sourceFiles("packages", "apps/api/src", "apps/web/src").filter(
      (f) => !FORMATTERS.test(f),
    );
    expect(
      tally(files, moneyText),
      "Format money with packages/core/src/money.ts through apps/web/src/lib/format.ts. If you removed money text from a listed file, lower or delete its BURN_DOWN entry.",
    ).toEqual(BURN_DOWN);
  });

  it("formats web money through the wrapper that honours Show cents", () => {
    const files = sourceFiles("apps/web/src").filter((f) => !FORMATTERS.test(f));
    expect(
      tally(files, (text) => count(text, CORE_FORMATTER)),
      "Import formatCents, formatDollars, formatSigned and formatNet from apps/web/src/lib/format.ts, which applies Show cents.",
    ).toEqual(SHOW_CENTS_BURN_DOWN);
  });
});
