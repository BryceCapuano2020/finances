import { beforeAll, describe, expect, it } from "vitest";
import { testD1 } from "../d1.ts";
import { budgetApp } from "./measure.ts";
import { seedVolume } from "./seed-volume.ts";
import { VOLUME_ROUTES } from "./volume-latency.ts";

// Deterministic gate for the volume ledger (50,000 transactions): which
// tables each route scans, not how long it takes. A wall-clock budget fails
// on a busy machine. A full scan of `transactions` reads every row.
const PLANNED = [
  "snapshot",
  "transactions first page",
  "transactions cursor page",
  "transactions last page",
  "transactions search",
  "transactions account",
  "transactions category",
];

const FULL_SCAN = /^SCAN (t|transactions)\b/;
const scans = new Map<string, string[]>();

// Wraps D1 so each prepared statement's query plan is recorded.
const planRecorder = (db: D1Database, plans: string[]): D1Database =>
  ({
    prepare: (sql: string) => {
      const record = async (params: unknown[]) => {
        const plan = await db
          .prepare(`EXPLAIN QUERY PLAN ${sql}`)
          .bind(...params)
          .all<{ detail: string }>();
        plans.push(...plan.results.map((r) => r.detail));
      };
      const wrap = (params: unknown[]): D1PreparedStatement => {
        const raw = db.prepare(sql).bind(...params);
        const first = async (column?: string) => {
          await record(params);
          return column === undefined ? raw.first() : raw.first(column);
        };
        const after =
          <T>(run: () => Promise<T>) =>
          async () => {
            await record(params);
            return run();
          };
        return {
          bind: (...values: unknown[]) => wrap(values),
          all: after(() => raw.all()),
          first,
          run: after(() => raw.run()),
          raw: after(() => raw.raw()),
        } as unknown as D1PreparedStatement;
      };
      return wrap([]);
    },
    batch: (statements: D1PreparedStatement[]) => db.batch(statements),
    exec: (sql: string) => db.exec(sql),
  }) as unknown as D1Database;

beforeAll(async () => {
  const db = testD1();
  await seedVolume(db);
  const plans: string[] = [];
  const send = budgetApp(planRecorder(db, plans));
  for (const name of PLANNED) {
    plans.length = 0;
    const res = await send({ method: "GET", url: VOLUME_ROUTES[name] as string });
    await res.arrayBuffer();
    scans.set(name, [...plans]);
  }
}, 180_000);

describe("query plans at volume", () => {
  it.each(PLANNED)("%s does not scan every transaction", (name) => {
    const plan = scans.get(name) ?? [];
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.filter((d) => FULL_SCAN.test(d))).toEqual([]);
  });
});
