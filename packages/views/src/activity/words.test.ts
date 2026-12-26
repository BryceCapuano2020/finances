import { type ChangeBatch, WHOLE_RECORD } from "@finances/core";
import { describe, expect, it } from "vitest";
import { moneyFormat } from "../format.ts";
import { actorView } from "./log.ts";
import { batchRow, runRow } from "./rows.ts";
import { runView, runWords } from "./sync-runs.ts";

const account = (id: string) => ({
  entity: "account" as const,
  entityId: id,
  field: WHOLE_RECORD,
  before: null,
  after: { id, institution: "Example Invest" },
});

const balance = {
  entity: "account" as const,
  entityId: "balance:a|2030-01-02",
  field: WHOLE_RECORD,
  before: null,
  after: { account_id: "a", balance_cents: 100 },
};

const batch = (over: Partial<ChangeBatch>): ChangeBatch => ({
  id: "b1",
  at: "2030-01-02T12:00:00.000Z",
  actor: { kind: "sync", source: "plaid" },
  rows: [],
  counts: { added: 0, updated: 0, removed: 0 },
  ...over,
});

const bankOf = () => "Example Invest";
const naming = { nameOf: () => undefined, money: moneyFormat(false), batches: [], skipped: {} };

const run = (id: string, batches: ChangeBatch[]) =>
  runRow(runView(id, batches, batches, bankOf), true);

describe("a link in Activity", () => {
  const rows = [account("plaid:a"), account("plaid:b"), account("plaid:c"), balance];
  const link = run("link:item1", [batch({ sessionId: "link:item1", connectionId: "item1", rows })]);

  it("says what was linked and how many accounts", () => {
    expect(link.title).toBe("Linked Example Invest");
    expect(link.pills).toEqual(["3 accounts"]);
    expect(link.total).toBeNull();
    expect(link.undo?.label).toBe("Undo");
    expect(link.undo?.spoken).toBe("Undo linking Example Invest");
    expect(link.undo?.ask).toBe("Removes accounts from Example Invest");
  });

  it("says when a sync brought nothing new", () => {
    const sync = run("run1", [batch({ sessionId: "run1", connectionId: "item1" })]);
    expect(sync.pills).toEqual(["No new transactions"]);
    expect(sync.undo?.label).toBe("Undo sync");
  });
});

it("a bank sync says it pauses the bank before its Undo", () => {
  const view = runView(
    "run1",
    [batch({ sessionId: "run1", connectionId: "item1" })],
    [],
    () => "Example Bank",
  );
  expect(runWords(view).ask).toBe("Pauses Example Bank until you resume it");
});

describe("a bank sync with no transactions", () => {
  it("is named in plain words", () => {
    expect(actorView({ kind: "sync", source: "plaid" }).name).toBe("Bank sync");
    expect(actorView({ kind: "sync", source: "plaid", name: "Example Bank" }).name).toBe(
      "Example Bank",
    );
    expect(batchRow(batch({ rows: [balance] }), naming).title).toBe("Accounts updated");
    expect(batchRow(batch({}), naming).title).toBe("No new transactions");
  });
});
