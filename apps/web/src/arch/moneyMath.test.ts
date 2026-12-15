import { describe, expect, it } from "vitest";
import { moneyMath } from "./moneyMath.ts";

const rules = (code: string) => [...new Set(moneyMath(code).map((h) => h.rule))];

describe("arithmetic on cents", () => {
  it("flags operators beside a Cents name", () => {
    expect(rules("const left = plan.capCents - row.spentCents;")).toEqual(["arithmetic"]);
    expect(rules("total += row.amountCents;")).toEqual(["arithmetic"]);
    expect(rules("const share = part / totalCents;")).toEqual(["arithmetic"]);
  });

  it("allows comparison, formatting, strings and comments", () => {
    expect(rules("if (row.amountCents > 0) show(row.amountCents);")).toEqual([]);
    expect(rules("const label = formatCents(row.amountCents);")).toEqual([]);
    expect(rules('const text = "spent - amountCents";')).toEqual([]);
    expect(rules("// left = capCents - spentCents")).toEqual([]);
    expect(rules("const next = { ...rowCents, id };")).toEqual([]);
    expect(rules("const f = (amountCents) => amountCents;")).toEqual([]);
    expect(rules("const row = `\x24{a}-\x24{b}`; const c = rowCents;")).toEqual([]);
  });
});

describe("reduce over cents", () => {
  it("flags a callback that adds a Cents value", () => {
    expect(rules("rows.reduce(\n  (sum, r) => sum + r.spentCents,\n  0,\n);")).toContain("reduce");
  });

  it("allows a reduce that does not add cents", () => {
    expect(rules("rows.reduce((map, r) => map.set(r.id, r), new Map());")).toEqual([]);
    expect(rules("rows.reduce((n, r) => n + 1, 0);")).toEqual([]);
  });
});

describe("rounding", () => {
  it("flags Math rounding of cents or a dollar conversion", () => {
    expect(rules("Math.round(row.planCents);")).toContain("rounding");
    expect(rules("Math.floor(value / 100);")).toContain("rounding");
  });

  it("allows rounding of other values", () => {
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
