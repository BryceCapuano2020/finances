import { describe, expect, it } from "vitest";
import { stream } from "../insights/testkit.ts";
import { mergeStreams } from "./merge.ts";

const monarch = stream({
  id: "monarch-77",
  merchant: "Harbor Gym",
  accountId: "a1",
  amountCents: -4500,
  source: "monarch",
});
const detected = stream({
  id: "harbor gym|fitness",
  merchant: "Harbor Gym",
  accountId: "a1",
  amountCents: -4600,
  source: "detected",
});

describe("mergeStreams", () => {
  it("keeps the non-detected copy of one stream", () => {
    expect(mergeStreams([detected, monarch]).map((s) => s.id)).toEqual(["monarch-77"]);
  });

  it("keeps both when the amounts are 12% apart", () => {
    const far = { ...detected, amountCents: -5100 };
    expect(mergeStreams([monarch, far])).toHaveLength(2);
  });

  it("keeps both when the accounts differ", () => {
    expect(mergeStreams([monarch, { ...detected, accountId: "a2" }])).toHaveLength(2);
  });

  it("merges when either account is null", () => {
    expect(mergeStreams([monarch, { ...detected, accountId: null }])).toHaveLength(1);
  });

  it("keeps both when the cadence differs", () => {
    expect(mergeStreams([monarch, { ...detected, cadence: "quarterly" }])).toHaveLength(2);
  });

  it("matches merchants ignoring case and spacing", () => {
    expect(mergeStreams([monarch, { ...detected, merchant: "  harbor   GYM " }])).toHaveLength(1);
  });

  it("marks the kept stream rejected when the dropped one was rejected", () => {
    const [kept] = mergeStreams([monarch, { ...detected, rejected: true }]);
    expect(kept?.rejected).toBe(true);
  });

  it("leaves two streams from the same side alone", () => {
    const other = { ...detected, id: "other" };
    expect(mergeStreams([detected, other])).toHaveLength(2);
  });
});
