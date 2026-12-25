import type { Account, ChangeBatch, ChangeRow, JsonValue } from "@finances/core";
import { describe, expect, it } from "vitest";
import { moneyFormat } from "../format.ts";
import { batchSummary, detailViews, historySummary, nameLookup } from "./log.ts";

const row = (field: string, before: JsonValue, after: JsonValue): ChangeRow => ({
  entity: "account",
  entityId: "plaid:a",
  field,
  before,
  after,
  label: "Work 401k",
});

const batch = (rows: ChangeRow[]): ChangeBatch => ({
  id: "b1",
  at: "2030-12-03T12:00:00.000Z",
  actor: { kind: "user" },
  rows,
});

const nameOf = nameLookup([], [], [{ id: "monarch:all", name: "Imported investments" } as Account]);
const money = moneyFormat(false);
const said = (...rows: ChangeRow[]) => batchSummary(batch(rows), nameOf, money);
const plain = (to: string) => ({ what: "Work 401k", field: null, from: null, to });

describe("an account's history", () => {
  it("says which account it is now part of and with how much", () => {
    const found = said(
      row("part_of", null, "monarch:all"),
      row("part_cents", null, 2_500_000),
      row("part_on", null, "2030-12-03"),
    );
    expect(found).toEqual(plain("Now part of Imported investments, $25,000"));
  });

  it("says one step that moved several accounts into one and closed it", () => {
    const of = (entityId: string, rows: ChangeRow[]) => rows.map((r) => ({ ...r, entityId }));
    const part = [row("part_of", null, "monarch:all"), row("part_cents", null, 100)];
    const close = of("monarch:all", [row("closed_on", null, "2030-12-03")]).map((r) => ({
      ...r,
      label: "Old 401k",
    }));
    const found = said(
      ...of("plaid:a", part),
      ...of("plaid:b", part),
      ...of("plaid:c", part),
      ...close,
    );
    expect(found).toEqual({ what: "Replaced Old 401k", field: null, from: null, to: "3 accounts" });
  });

  it("says several accounts became part of one that stays open", () => {
    const of = (entityId: string) => ({ ...row("part_of", null, "monarch:all"), entityId });
    expect(said(of("plaid:a"), of("plaid:b"))).toMatchObject({
      what: "2 accounts",
      to: "Now part of Imported investments",
    });
  });

  it("says when it stops being part of one", () => {
    const found = said(row("part_of", "monarch:all", null), row("part_cents", 100, null));
    expect(found).toEqual(plain("No longer part of Imported investments"));
  });

  it("says closed with the day, and reopened", () => {
    expect(said(row("closed_on", null, "2030-12-03"))).toEqual(plain("Closed"));
    expect(said(row("closed_on", "2030-12-03", null))).toEqual(plain("Reopened"));
  });

  it("says it for a step a bank link made, which carries empty counts", () => {
    const step = {
      ...batch([row("closed_on", null, "2030-12-01")]),
      actor: { kind: "sync" as const, source: "plaid" },
      sessionId: "link:item-1",
      counts: { added: 0, updated: 0, removed: 0 },
    };
    expect(historySummary(step, nameOf, money).to).toBe("Closed Dec 1");
  });

  it("leaves the day out only beside the same day", () => {
    const late = { ...batch([row("closed_on", null, "2030-12-03")]), at: "2030-12-04T02:00:00Z" };
    expect(historySummary(late, nameOf, money).to).toBe("Closed Dec 3");
  });

  it("never shows an internal id or a field name", () => {
    const rows = [
      row("persistent_account_id", null, "pa-1"),
      row("external_id", "old", "new"),
      row("balance_missing", 0, 1),
      row("bank_last_reported_on", null, "2030-12-03"),
      row("official_name", null, "Example 401(k)"),
    ];
    expect(said(...rows)).toMatchObject({ field: "Bank name", to: "Example 401(k)" });
    expect(detailViews(rows, nameOf, money).map((d) => d.field)).toEqual(["Bank name"]);
  });

  it("names accounts and days in the details", () => {
    const rows = [row("part_of", null, "monarch:all"), row("closed_on", null, "2030-12-03")];
    expect(detailViews(rows, nameOf, money).map((d) => [d.field, d.after])).toEqual([
      ["Part of", "Imported investments"],
      ["Closed", "Dec 3"],
    ]);
  });
});
