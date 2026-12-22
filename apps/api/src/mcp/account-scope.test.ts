import type { ChangeBatch, ChangeRow } from "@finances/core";
import { describe, expect, it } from "vitest";
import { call, fakeLedger, readContext } from "../../test/mcp-read.ts";
import { TRACKED } from "../db/changes/tracked.ts";
import { ruleOf } from "./account-rules.ts";
import { accountScope } from "./account-scope.ts";
import { listChanges } from "./tools/read/changes.ts";
import { undoChangeTool } from "./tools/write/undo.ts";

const ACCOUNT_OF: Record<string, string> = {
  "plaid:tx-a": "A",
  "plaid:tx-b": "B",
  "manual:tx-b": "B",
  "import:tx-b": "B",
  "plain-b": "B",
};

const edit = (entityId: string): ChangeRow => ({
  entity: "transaction",
  entityId,
  field: "notes",
  before: "",
  after: "x",
});

const link = (kind: string, out: string, into: string): ChangeRow => ({
  entity: kind === "payback_link" ? "payback_link" : "transfer_link",
  entityId: `${kind}:l1`,
  field: "*",
  before: null,
  after: { id: "l1", out_id: out, in_id: into, charge_id: out, payback_id: into },
});

const batchOf = (id: string, rows: ChangeRow[]): ChangeBatch => ({
  id,
  at: "2030-12-10T10:00:00Z",
  actor: { kind: "user" },
  rows,
});

const scopedContext = (batches: ChangeBatch[]) => {
  const ledger = fakeLedger({ batches });
  return readContext(
    {},
    {
      ledger: {
        ...ledger,
        transactionById: async (id: string) =>
          ACCOUNT_OF[id] === "A" ? ({ id, accountId: "A" } as never) : null,
        changeBatches: async (ids: string[]) => batches.filter((b) => ids.includes(b.id)),
        undoChange: async (changeId: string) => ({
          kind: "preview",
          rows: batches.find((b) => b.id === changeId)?.rows ?? [],
          skipped: [],
        }),
      } as never,
      connection: { id: "k-1", accountIds: ["A"] },
    },
  );
};

const outside: [string, ChangeRow[]][] = [
  ["a Plaid-style id", [edit("plaid:tx-b")]],
  ["a manual id", [edit("manual:tx-b")]],
  ["an imported id", [edit("import:tx-b")]],
  ["an unknown id", [edit("plaid:missing")]],
  ["a transfer link spanning A and B", [link("transfer_pair", "plaid:tx-a", "manual:tx-b")]],
  ["a payback link spanning A and B", [link("payback_link", "plaid:tx-a", "import:tx-b")]],
  [
    "a link row with no transactions",
    [link("transfer_pair", "", "")].map((r) => ({ ...r, after: {} })),
  ],
];

describe("a connection scoped to account A", () => {
  it("allows a change on A and a link inside A", async () => {
    const scope = accountScope(scopedContext([]));
    expect(await scope.allows(edit("plaid:tx-a"))).toBe(true);
    expect(await scope.allows(link("transfer_pair", "plaid:tx-a", "plaid:tx-a"))).toBe(true);
  });

  describe.each(outside)("with %s", (_, rows) => {
    it("hides the change from the change log", async () => {
      const ctx = scopedContext([batchOf("b1", rows)]);
      const { data } = await call(listChanges, {}, ctx);
      expect(data.rows).toEqual([]);
    });

    it("hides the change from an undo preview", async () => {
      const ctx = scopedContext([batchOf("b1", rows)]);
      const outcome = await undoChangeTool.plan({ change_id: "b1" }, ctx);
      expect(outcome).toMatchObject({ ok: false, error: { code: "not_found" } });
    });
  });
});

describe("a connection limited to a1, row by row", () => {
  const batch = (rows: ChangeRow[]) => batchOf("b1", rows);
  const limited = (rows: ChangeRow[]) => {
    const ctx = scopedContext([batch(rows)]);
    return {
      ctx,
      scope: accountScope({
        ...ctx,
        allows: (id: string) => id === "A" || id === "plaid:a",
      } as never),
    };
  };
  const raw = (account: string): ChangeRow => ({
    entity: "connection",
    entityId: "plaid_raw_transaction:t9",
    field: "*",
    before: {
      transaction_id: "t9",
      json: JSON.stringify({
        account_id: account.toLowerCase(),
        amount: 987.65,
        name: "Hidden Shop",
      }),
    },
    after: null,
  });
  const field = (entity: string, entityId: string, f: string, after: string): ChangeRow => ({
    entity: entity as never,
    entityId,
    field: f,
    before: null,
    after,
  });
  const cases: [string, ChangeRow, boolean][] = [
    ["raw bank transaction of B", raw("B"), false],
    ["raw bank transaction of A", raw("A"), true],
    [
      "raw bank account of B, one field",
      field("connection", "plaid_raw_account:B", "json", "{}"),
      false,
    ],
    [
      "item account of B, one field",
      field("connection", "plaid_item_account:B", "item_id", "i"),
      false,
    ],
    ["stream, one field", field("setting", "recurring_stream:s1", "category_id", "c"), false],
    [
      "stream of B, whole row",
      {
        entity: "setting",
        entityId: "recurring_stream:s1",
        field: "*",
        before: null,
        after: { id: "s1", account_id: "B" },
      },
      false,
    ],
    ["holding of A, one field", field("account", "holding:A|VTI", "quantity", "3"), true],
    ["holding of B, one field", field("account", "holding:B|VTI", "quantity", "3"), false],
    ["category rename", field("category", "c1", "name", "x"), true],
  ];
  it.each(cases)("%s", async (_, row, allowed) => {
    const { scope } = limited([row]);
    expect(await scope.allows(row)).toBe(allowed);
  });

  it("hides a raw row from list_changes and refuses its undo", async () => {
    const ctx = scopedContext([batchOf("b1", [raw("B")])]);
    const { data } = await call(listChanges, { response_format: "detailed" }, ctx);
    expect(JSON.stringify(data)).not.toContain("Hidden Shop");
    const outcome = await undoChangeTool.plan({ change_id: "b1" }, ctx);
    expect(outcome).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("shows everything to a connection with all accounts", async () => {
    const ctx = readContext({}, { connection: { id: "k", accountIds: "all" } } as never);
    expect(await accountScope(ctx).allows(raw("B"))).toBe(true);
  });

  it("states a rule for every tracked table", () => {
    for (const t of TRACKED) expect(ruleOf(t.entity, `${t.prefix ?? ""}x`), t.table).toBeDefined();
  });
});
