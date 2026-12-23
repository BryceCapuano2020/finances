import type { ChangeBatch } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call, fakeLedger, readContext } from "../../../../test/mcp-read.ts";
import { listChanges } from "./changes.ts";

const batch = (
  id: string,
  at: string,
  actor: ChangeBatch["actor"],
  over: Partial<ChangeBatch> = {},
): ChangeBatch => ({
  id,
  at,
  actor,
  rows: [
    {
      entity: "transaction",
      entityId: "t1",
      field: "categoryId",
      before: "a",
      after: "b",
      label: "Corner Market",
    },
    { entity: "transaction", entityId: "t2", field: "categoryId", before: "a", after: "b" },
  ],
  ...over,
});

const batches: ChangeBatch[] = [
  batch(
    "b5",
    "2026-12-10T10:00:00Z",
    { kind: "agent", clientId: "c-1", name: "Helper" },
    {
      connectionId: "k-1",
      sessionId: "s-1",
      tool: "update_transactions",
      summary: "Recategorized 2 rows",
    },
  ),
  batch("b4", "2026-12-09T10:00:00Z", { kind: "user" }, { undoneBy: "b6" }),
  batch(
    "b3",
    "2026-12-08T10:00:00Z",
    { kind: "agent", clientId: "c-2", name: "Other" },
    { connectionId: "k-2", sessionId: "s-2", tool: "save_tag" },
  ),
  batch("b2", "2026-12-05T10:00:00Z", { kind: "rule", ruleId: "r1", name: "Coffee" }),
  batch("b1", "2026-11-01T10:00:00Z", { kind: "user" }),
];
const ctx = () => readContext({ batches }, { connection: { id: "k-1" } });
type Row = {
  change_id: string;
  summary: string;
  rows_count: number;
  rows?: unknown[];
  undone_by?: string;
};
const rows = (data: Record<string, unknown>) => data.rows as Row[];

it("lists changes newest first with a one line summary", async () => {
  const { data } = await call(listChanges, {}, ctx());
  expect(rows(data).map((r) => r.change_id)).toEqual(["b5", "b4", "b3", "b2", "b1"]);
  expect(rows(data)[0]).toMatchObject({ summary: "Recategorized 2 rows", rows_count: 2 });
  expect(rows(data)[1]?.undone_by).toBe("b6");
  expect(rows(data)[0]).not.toHaveProperty("rows");
  expect(validateOutput(listChanges, data)).toBeNull();
});

it("filters by date", async () => {
  const { data } = await call(listChanges, { from: "2026-12-05", to: "2026-12-09" }, ctx());
  expect(rows(data).map((r) => r.change_id)).toEqual(["b4", "b3", "b2"]);
});

it("filters by connection", async () => {
  expect(
    rows((await call(listChanges, { connection: "app" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b4", "b2", "b1"]);
  expect(
    rows((await call(listChanges, { connection: "this" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b5"]);
  expect(
    rows((await call(listChanges, { connection: "k-2" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b3"]);
});

it("filters by tool and by session", async () => {
  expect(
    rows((await call(listChanges, { tool: "save_tag" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b3"]);
  expect(
    rows((await call(listChanges, { session: "s-1" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b5"]);
});

it("shows the tool, session and recorded summary", async () => {
  const first = rows((await call(listChanges, {}, ctx())).data)[0];
  expect(first).toMatchObject({
    tool: "update_transactions",
    session: "s-1",
    connection_id: "k-1",
    summary: "Recategorized 2 rows",
  });
});

it("returns the changed rows when detailed", async () => {
  const { data } = await call(listChanges, { response_format: "detailed", limit: 1 }, ctx());
  expect(rows(data)[0]?.rows).toHaveLength(2);
  expect(validateOutput(listChanges, data)).toBeNull();
});

it("pages", async () => {
  const first = await call(listChanges, { limit: 2 }, ctx());
  expect(rows(first.data)).toHaveLength(2);
  const second = await call(listChanges, { limit: 2, cursor: first.data.next_cursor }, ctx());
  expect(rows(second.data).map((r) => r.change_id)).toEqual(["b3", "b2"]);
});

it("keeps only rows, labels and batches in the accounts this connection may see", async () => {
  const ledger = fakeLedger({
    batches: [
      batch("b3", "2026-12-10T10:00:00Z", { kind: "user" }, { summary: "Recategorized Bus Line" }),
      batch(
        "b2",
        "2026-12-09T10:00:00Z",
        { kind: "agent", clientId: "c-2", name: "Other" },
        {
          connectionId: "k-2",
          summary: "Balance for Card",
          rows: [
            {
              entity: "account",
              entityId: "balance:card|2026-12-01",
              field: "balance_cents",
              before: 1,
              after: 2,
              label: "Card",
            },
            { entity: "transaction", entityId: "t2", field: "notes", before: "", after: "x" },
          ],
        },
      ),
      batch(
        "b1",
        "2026-12-08T10:00:00Z",
        { kind: "user" },
        {
          rows: [{ entity: "category", entityId: "c9", field: "name", before: "A", after: "B" }],
        },
      ),
    ],
  });
  const restricted = readContext(
    {},
    {
      ledger: {
        ...ledger,
        transactionById: async (id: string) =>
          ({ id, accountId: id === "t1" ? "checking" : "card" }) as never,
      },
      connection: { id: "k-1", accountIds: ["checking"] },
    },
  );
  const { data } = await call(listChanges, { response_format: "detailed" }, restricted);
  expect(rows(data).map((r) => r.change_id)).toEqual(["b3", "b1"]);
  const [first] = rows(data);
  expect(first?.rows_count).toBe(1);
  expect(first?.rows).toEqual([expect.objectContaining({ entity_id: "t1" })]);
  expect(first?.summary).not.toContain("Bus Line");
  expect(validateOutput(listChanges, data)).toBeNull();
});

it("counts merge and delete batches by kind", async () => {
  const kinds = [
    batch(
      "d1",
      "2026-12-11T10:00:00Z",
      { kind: "user" },
      {
        tool: "delete_transactions",
        rows: [
          { entity: "transaction", entityId: "t1", field: "*", before: null, after: null },
          { entity: "transaction", entityId: "t1", field: "notes", before: "a", after: null },
          { entity: "transaction", entityId: "t2", field: "*", before: null, after: null },
          {
            entity: "transaction",
            entityId: "payback_link:l1",
            field: "*",
            before: null,
            after: null,
          },
        ],
      },
    ),
    batch("u1", "2026-12-10T10:00:00Z", { kind: "user" }, { tool: "update_transactions" }),
  ];
  const { data } = await call(listChanges, {}, readContext({ batches: kinds }));
  expect(rows(data)[0]).toMatchObject({
    counts_by_kind: { transaction: 2, payback_link: 1 },
    rows_count: 3,
  });
  expect(rows(data)[1]).not.toHaveProperty("counts_by_kind");
  expect(validateOutput(listChanges, data)).toBeNull();
});

it("counts a merge by entity kind and by pair, not by id prefix", async () => {
  const merge = batch(
    "m1",
    "2026-12-11T10:00:00Z",
    { kind: "user" },
    {
      tool: "merge_transactions",
      rows: [
        { entity: "transaction", entityId: "plaid:1", field: "notes", before: null, after: "x" },
        { entity: "transaction", entityId: "monarch:1", field: "*", before: null, after: null },
        {
          entity: "transaction",
          entityId: "removed:monarch:1",
          field: "*",
          before: null,
          after: null,
        },
      ],
    },
  );
  const { data } = await call(listChanges, {}, readContext({ batches: [merge] }));
  expect(rows(data)[0]).toMatchObject({
    counts_by_kind: { transaction: 2, removed: 1 },
    rows_count: 1,
  });
});

it("counts holdings and investment flows apart from the account they belong to", async () => {
  const removal = batch(
    "d2",
    "2026-12-12T10:00:00Z",
    { kind: "user" },
    {
      tool: "delete_items",
      rows: [
        { entity: "account", entityId: "a1", field: "*", before: null, after: null },
        { entity: "account", entityId: "holding:a1|FUND", field: "*", before: null, after: null },
        { entity: "account", entityId: "flow:f1", field: "*", before: null, after: null },
      ],
    },
  );
  const { data } = await call(listChanges, {}, readContext({ batches: [removal] }));
  expect(rows(data)[0]).toMatchObject({ counts_by_kind: { account: 1, holding: 1, flow: 1 } });
});
