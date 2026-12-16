import { describe, expect, it } from "vitest";
import { isScanned, moneyMath } from "./moneyMath.ts";

const rules = (code: string) => [...new Set(moneyMath(code).map((h) => h.rule))];

describe("arithmetic on cents", () => {
  it("flags operators beside a Cents name", () => {
    expect(rules("const left = plan.capCents - row.spentCents;")).toEqual(["arithmetic"]);
    expect(rules("total += row.amountCents;")).toEqual(["arithmetic"]);
    expect(rules("const share = part / totalCents;")).toEqual(["arithmetic"]);
    expect(rules("spent.set(day, (spent.get(day) ?? 0) - cents);")).toEqual(["arithmetic"]);
    expect(rules("const half = b.cents % 2;")).toEqual(["arithmetic"]);
    expect(rules("const x = row.amount_cents + 1;")).toEqual(["arithmetic"]);
    expect(rules("const x = centsTotal + 1;")).toEqual(["arithmetic"]);
    expect(rules('const x = r["amountCents"] + 1;')).toEqual(["arithmetic"]);
    expect(rules("const x = row.amountCents! + 1;")).toEqual(["arithmetic"]);
    expect(rules("const x = (row.amountCents as number) + 1;")).toEqual(["arithmetic"]);
  });

  it("allows comparison, formatting, strings and comments", () => {
    expect(rules("if (row.amountCents > 0) show(row.amountCents);")).toEqual([]);
    expect(rules("const label = formatCents(row.amountCents);")).toEqual([]);
    expect(rules('const text = "spent - amountCents";')).toEqual([]);
    expect(rules("// left = capCents - spentCents")).toEqual([]);
    expect(rules("const next = { ...rowCents, id };")).toEqual([]);
    expect(rules("const f = (amountCents) => amountCents;")).toEqual([]);
    expect(rules("const label = formatNet(-cents);")).toEqual([]);
    expect(rules("function flip() { return -amountCents; }")).toEqual([]);
    expect(rules("const row = `\x24{a}-\x24{b}`; const c = rowCents;")).toEqual([]);
  });
});

describe("comparison of cents", () => {
  it("flags one cents value ordered against another", () => {
    expect(rules("const over = b.cents > avgCents;")).toEqual(["comparison"]);
    expect(rules('const c = `bar \x24{b.cents > avgCents ? "over" : ""}`;')).toEqual([
      "comparison",
    ]);
    expect(rules("if (toCents < cents) return null;")).toEqual(["comparison"]);
    expect(rules("if (row.spentCents >= plan.capCents) warn();")).toEqual(["comparison"]);
    expect(rules("if ((a.cents as number) <= b.limitCents) ok();")).toEqual(["comparison"]);
  });

  it("flags one cents value checked for equality against another", () => {
    expect(rules("if (parsed.cents !== cents) save();")).toEqual(["comparison"]);
    expect(rules("const done = cmp.referenceToDateCents === cmp.referenceTotalCents;")).toEqual([
      "comparison",
    ]);
    expect(rules("if (a.cents == b.planCents) same();")).toEqual(["comparison"]);
    expect(rules("if (a.cents != b.planCents) differ();")).toEqual(["comparison"]);
  });

  it("allows a cents value checked against a constant", () => {
    expect(rules("if (parsed.cents === 0) clear();")).toEqual([]);
    expect(rules("if (row.amountCents !== undefined) show(row.amountCents);")).toEqual([]);
    expect(rules("if (row.amountCents > 0) show(row.amountCents);")).toEqual([]);
    expect(rules("if (row.amountCents < LIMIT) show(row.amountCents);")).toEqual([]);
    expect(rules("const arrow = (amountCents) => amountCents;")).toEqual([]);
  });
});

describe("reduce over cents", () => {
  it("flags a callback that adds a Cents value", () => {
    expect(rules("rows.reduce(\n  (sum, r) => sum + r.spentCents,\n  0,\n);")).toContain("reduce");
  });

  it("flags a zero-seeded sum or difference with no Cents name", () => {
    expect(rules("balances.reduce((sum, c) => sum + c, 0);")).toEqual(["reduce"]);
    expect(rules("rows.reduce((total, t) => total - (amounts.get(t.id) ?? 0), 0);")).toEqual([
      "reduce",
    ]);
  });

  it("flags a seed written as 0 as number", () => {
    expect(rules("balances.reduce((sum, c) => sum + c, 0 as number);")).toEqual(["reduce"]);
  });

  it("flags generics, reduceRight and zero seeds in other spellings", () => {
    expect(rules("balances.reduce<number>((sum, c) => sum + c, 0);")).toEqual(["reduce"]);
    expect(rules("balances.reduceRight((sum, c) => sum + c, 0);")).toEqual(["reduce"]);
    expect(rules("balances.reduce((sum, c) => sum + c, 0.0);")).toEqual(["reduce"]);
    expect(rules("balances.reduce((sum, c) => sum + c, 0 satisfies number);")).toEqual(["reduce"]);
  });

  it("allows a reduce that does not add cents", () => {
    expect(rules("rows.reduce((map, r) => map.set(r.id, r), new Map());")).toEqual([]);
    expect(rules("rows.reduce((max, r) => Math.max(max, r.size), 0);")).toEqual([]);
  });
});

describe("rounding", () => {
  it("flags Math rounding of cents or a dollar conversion", () => {
    expect(rules("Math.round(row.planCents);")).toContain("rounding");
    expect(rules("Math.floor(value / 100);")).toContain("rounding");
  });

  it("allows rounding of other values", () => {
    expect(rules("Math.round(bars.reduce((s, b) => s + b.cents, 0) / bars.length);")).toContain(
      "rounding",
    );
    expect(rules("Math.round(pixels);")).toEqual([]);
    expect(rules("Math.max(0, row.amountCents);")).toEqual([]);
  });
});

describe("dollar scale", () => {
  it("flags / 100 and * 100 on money lines", () => {
    expect(rules("const dollars = valueCents / 100;")).toContain("dollar-scale");
    expect(rules("const amountCents = dollars * 100;")).toContain("dollar-scale");
  });

  it("allows percent widths, other numbers and non-money lines", () => {
    expect(rules("const width = `\x24{(share / peak) * 100}%`;")).toEqual([]);
    expect(rules("const pages = total / 1000;")).toEqual([]);
    expect(rules("const half = size / 100;")).toEqual([]);
  });
});

describe("reporting", () => {
  it("gives the line number and source text", () => {
    expect(moneyMath("const a = 1;\nconst b = xCents + 1;")).toEqual([
      { line: 2, rule: "arithmetic", text: "const b = xCents + 1;" },
    ]);
  });
});

describe("which files are scanned", () => {
  it("scans arch files that are not tests", () => {
    expect(isScanned("arch/zzI.ts")).toBe(true);
  });

  it("skips tests, e2e, the input parser and telemetry", () => {
    expect(isScanned("lib/budget.test.ts")).toBe(false);
    expect(isScanned("lib/x.e2e.ts")).toBe(false);
    expect(isScanned("lib/moneyInput.ts")).toBe(false);
    expect(isScanned("telemetry/requests.ts")).toBe(false);
    expect(isScanned("lib/budget.ts")).toBe(true);
  });
});
