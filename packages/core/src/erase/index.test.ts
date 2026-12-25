import { describe, expect, it } from "vitest";
import { confirmsErase, deletionSummary } from "./index.ts";

describe("the typed confirmation", () => {
  it("takes DELETE and nothing else", () => {
    expect(confirmsErase("DELETE")).toBe(true);
    for (const typed of ["", "delete", "Delete", " DELETE", "DELETE ", "DELET", null, true, {}])
      expect(confirmsErase(typed)).toBe(false);
  });
});

describe("what a delete takes away", () => {
  it("counts banks as linked items and assistants as connections not yet revoked", () => {
    expect(
      deletionSummary({
        transactions: 3,
        accounts: 2,
        banks: 1,
        connections: [{ revokedAt: null }, { revokedAt: "2026-01-02" }, { revokedAt: null }],
      }),
    ).toEqual([
      { label: "Transactions", count: 3 },
      { label: "Accounts", count: 2 },
      { label: "Banks", count: 1 },
      { label: "Agents", count: 2 },
    ]);
  });
});
