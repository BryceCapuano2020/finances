import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import { lastImportDate } from "./importDate.ts";
import type { Snapshot, Transaction } from "./merchant.ts";

const snapshot = (
  accounts: Pick<Account, "id" | "source">[],
  transactions: Pick<Transaction, "accountId" | "date">[],
) => ({ accounts, transactions }) as unknown as Snapshot;

describe("lastImportDate", () => {
  it("is the newest transaction date of that source's accounts", () => {
    const s = snapshot(
      [
        { id: "m1", source: "monarch" },
        { id: "p1", source: "plaid" },
      ],
      [
        { accountId: "m1", date: "2030-11-20" },
        { accountId: "m1", date: "2030-12-08" },
        { accountId: "p1", date: "2030-12-10" },
      ],
    );
    expect(lastImportDate(s, "monarch")).toBe("2030-12-08");
  });

  it("is null without transactions", () => {
    expect(lastImportDate(snapshot([{ id: "m1", source: "monarch" }], []), "monarch")).toBeNull();
  });
});
