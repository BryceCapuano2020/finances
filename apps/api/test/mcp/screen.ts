import { historyStart, type Snapshot, type Transaction } from "@finances/core";
import type { Env } from "../../src/env.ts";
import { buildApp } from "../../src/index.ts";
import type { ReadToolDef, ToolDef } from "../../src/mcp/contract.ts";
import { makeCategory, makeTransaction } from "../builders.ts";
import { testContext } from "../mcp.ts";
import { call } from "../mcp-read.ts";
import { writeFixture } from "./write-fixture.ts";

export const TODAY = "2030-02-15";
export const NOW = new Date(`${TODAY}T12:00:00Z`);

const MONTHS = [
  "2029-02",
  "2029-03",
  "2029-04",
  "2029-05",
  "2029-06",
  "2029-07",
  "2029-08",
  "2029-09",
  "2029-10",
  "2029-11",
  "2029-12",
  "2030-01",
  "2030-02",
];

const monthRows = (month: string, i: number): Transaction[] =>
  [
    {
      id: "food",
      day: "03",
      categoryId: "c1",
      amountCents: -(4_000 + i * 310),
      merchant: "Market",
    },
    { id: "home", day: "09", categoryId: "c2", amountCents: -(2_000 + i * 170), merchant: "Depot" },
    { id: "more", day: "14", categoryId: "c1", amountCents: -(1_500 + i * 90), merchant: "Bakery" },
    {
      id: "pay",
      day: "01",
      categoryId: "pay",
      amountCents: 90_000 + i * 500,
      merchant: "Employer",
    },
    {
      id: "move",
      day: "05",
      categoryId: "move",
      amountCents: -(7_000 + i),
      merchant: "To Savings",
    },
  ].map(({ id, day, ...over }) =>
    makeTransaction({ ...over, id: `${id}-${month}`, date: `${month}-${day}`, rawDescription: id }),
  );

export const screenWorld = async (extra: Transaction[] = []) => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([
    makeCategory({ id: "pay", name: "Salary", group: "Income", kind: "income" }),
    makeCategory({ id: "move", name: "Moves", group: "Moves", kind: "transfer" }),
  ]);
  await f.ledger.upsertTransactions([...MONTHS.flatMap(monthRows), ...extra]);
  const env = { DB: f.db, APP_TIME_ZONE: "UTC" } as unknown as Env;
  const app = buildApp(env, () => ({ verify: async () => true }));
  const get = async <T>(path: string) => {
    const res = await app.request(path, { headers: { "cf-access-jwt-assertion": "t" } }, env);
    return (await res.json()) as T;
  };
  /** The snapshot the web app computes from: hidden accounts are not in its list. */
  const screen = async (): Promise<Snapshot> => {
    const from = historyStart(TODAY);
    const loaded = await get<Snapshot>(`/api/snapshot?from=${from}&to=${TODAY}`);
    return { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
  };
  const read = async (tool: ReadToolDef<never, unknown> | ToolDef, args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    const out = await call(tool as ToolDef, args, ctx);
    if (out.isError) throw new Error(JSON.stringify(out.data));
    return out.data as any;
  };
  return { ...f, get, screen, read };
};
