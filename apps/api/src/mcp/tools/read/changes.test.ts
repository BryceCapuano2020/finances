import type { ChangeBatch } from "@finances/core";
import { expect, it } from "vitest";
import { call, readContext } from "../../../../test/mcp-read.ts";
import { listChanges } from "./changes.ts";
import { validateOutput } from "./testing.ts";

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
  batch("b5", "2030-12-10T10:00:00Z", { kind: "agent", clientId: "c-1", name: "Helper" }),
  batch("b4", "2030-12-09T10:00:00Z", { kind: "user" }, { undoneBy: "b6" }),
  batch("b3", "2030-12-08T10:00:00Z", { kind: "agent", clientId: "c-2", name: "Other" }),
  batch("b2", "2030-12-05T10:00:00Z", { kind: "rule", ruleId: "r1", name: "Coffee" }),
  batch("b1", "2030-11-01T10:00:00Z", { kind: "user" }),
];
const ctx = () => readContext({ batches }, { connection: { clientId: "c-1" } });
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
  expect(rows(data)[0]).toMatchObject({ summary: "2 rows: transaction", rows_count: 2 });
  expect(rows(data)[1]?.undone_by).toBe("b6");
  expect(rows(data)[0]).not.toHaveProperty("rows");
  expect(validateOutput(listChanges, data)).toBeNull();
});

it("filters by date", async () => {
  const { data } = await call(listChanges, { from: "2030-12-05", to: "2030-12-09" }, ctx());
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
    rows((await call(listChanges, { connection: "c-2" }, ctx())).data).map((r) => r.change_id),
  ).toEqual(["b3"]);
});

it("filters by tool when the log records steps", async () => {
  const stepped = [
    batch("s1", "2030-12-10T10:00:00Z", { kind: "agent", clientId: "c-1", name: "Helper" }, {
      steps: [{ tool: "update_transactions", summary: "x", at: "2030-12-10T10:00:00Z" }],
    } as Partial<ChangeBatch>),
    ...batches,
  ];
  const { data } = await call(
    listChanges,
    { tool: "update_transactions" },
    readContext({ batches: stepped }, { connection: { clientId: "c-1" } }),
  );
  expect(rows(data).map((r) => r.change_id)).toEqual(["s1"]);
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
