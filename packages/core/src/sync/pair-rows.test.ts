import { describe, expect, it } from "vitest";
import { pairRows } from "./pair-rows.ts";
import type { MatchableRow } from "./types.ts";

let n = 0;
const row = (date: string, amount_cents: number, merchant = "Shop"): MatchableRow => ({
  id: `r${String(++n).padStart(4, "0")}`,
  date,
  amount_cents,
  merchant,
  raw_description: "",
  pending: false,
});
const names = (out: ReturnType<typeof pairRows>) =>
  out.pairs.map((p) => `${p.left.merchant}>${p.right.merchant}`);

describe("pairRows", () => {
  it("pairs a cleaned name with a raw description two days apart", () => {
    const out = pairRows([row("2030-03-01", -1200, "Cafe")], [row("2030-03-03", -1200, "CAFE 12")]);
    expect(out.pairs).toMatchObject([{ days: 2, confidence: "sure" }]);
    const odd = pairRows(
      [row("2030-03-01", -1200, "Cafe")],
      [row("2030-03-03", -1200, "POS 8841")],
    );
    expect(odd.pairs[0]?.confidence).toBe("likely");
  });

  it("does not pair rows more than the window apart", () => {
    const out = pairRows([row("2030-03-01", -1200)], [row("2030-03-05", -1200)]);
    expect(out.pairs).toEqual([]);
    expect([out.only_left.length, out.only_right.length]).toEqual([1, 1]);
    expect(pairRows([row("2030-03-01", -1200)], [row("2030-03-05", -1200)], 4).pairs).toHaveLength(
      1,
    );
  });

  it("pairs a daily charge shifted one day in order", () => {
    const l = ["01", "02", "03"].map((d) => row(`2030-03-${d}`, -500, `m${d}`));
    const r = ["02", "03", "04"].map((d) => row(`2030-03-${d}`, -500, `p${d}`));
    expect(names(pairRows(l, r))).toEqual(["m01>p02", "m02>p03", "m03>p04"]);
  });

  it("reports equally close twins as tied", () => {
    const out = pairRows(
      [row("2030-03-02", -2000)],
      [row("2030-03-01", -2000), row("2030-03-03", -2000)],
    );
    expect(out.pairs.map((p) => p.confidence)).toEqual(["tied"]);
    expect(out.pairs[0]?.tied_with).toHaveLength(1);
    expect(out.only_right).toEqual([]);
  });

  it("takes the closest date and leaves the spare", () => {
    const out = pairRows(
      [row("2030-03-02", -2000, "m")],
      [row("2030-03-02", -2000, "near"), row("2030-03-05", -2000, "far")],
    );
    expect(names(out)).toEqual(["m>near"]);
    expect(out.only_right.map((r) => r.merchant)).toEqual(["far"]);
  });

  it("pairs same-day duplicates one to one and never pairs other amounts", () => {
    const out = pairRows(
      [row("2030-03-02", -700, "a"), row("2030-03-02", -700, "b")],
      [row("2030-03-02", -700, "c"), row("2030-03-02", -700, "d"), row("2030-03-02", -701)],
    );
    expect(out.pairs).toHaveLength(2);
    expect(out.pairs.every((p) => p.confidence !== "tied")).toBe(true);
    expect(out.only_right).toHaveLength(1);
  });

  it("pairs identical charges on nearby days in sequence, whatever the input order", () => {
    const l = ["03", "01", "02"].map((d) => row(`2030-03-${d}`, -550, `m${d}`));
    const r = ["06", "03", "03"].map((d, i) => row(`2030-03-${d}`, -550, `p${d}${i}`));
    const out = pairRows(l, r, 5);
    expect(names(out)).toEqual(["m01>p031", "m02>p032", "m03>p060"].map((x) => x).sort());
  });
});
