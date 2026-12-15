import { describe, expect, it } from "vitest";
import type { DatedBalance } from "../domain.ts";
import { likeForLikeChange } from "./change.ts";

const bal = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});

describe("likeForLikeChange", () => {
  const balances = [
    bal("old", "2026-01-01", 100_000),
    bal("old", "2026-06-01", 110_000),
    bal("old", "2026-12-01", 120_000),
    bal("new", "2026-09-01", 400_000),
    bal("new", "2026-12-01", 410_000),
  ];

  it("counts only accounts that have a balance at the start", () => {
    expect(likeForLikeChange(balances, "2026-03-01", "2026-12-10")).toBe(20_000);
  });

  it("adds an account once the period starts after its history does", () => {
    expect(likeForLikeChange(balances, "2026-09-01", "2026-12-10")).toBe(10_000 + 10_000);
  });

  it("takes the latest balance on or before each date and counts debt as negative", () => {
    const debt = [bal("loan", "2026-01-01", -50_000), bal("loan", "2026-08-01", -30_000)];
    expect(likeForLikeChange(debt, "2026-02-01", "2026-12-10")).toBe(20_000);
  });

  it("is null without any account at the start", () => {
    expect(likeForLikeChange(balances, "2025-01-01", "2026-12-10")).toBeNull();
    expect(likeForLikeChange([], "2026-01-01", "2026-12-10")).toBeNull();
  });
});
