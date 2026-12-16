import "../cloudflare-workers.ts";
import type { Env } from "../../src/env.ts";
import { buildApp } from "../../src/index.ts";
import { testD1 } from "../d1.ts";
import { type RowStats, rowStatsD1 } from "./row-stats-d1.ts";
import type { Scenario } from "./scenarios.ts";
import { seedLedger } from "./seed-ledger.ts";

export interface Measured {
  route: string;
  status: number;
  queries: number;
  rowsRead: number;
  rowsWritten: number;
}

const ROUTE_BLOB = 2;
const QUERIES = 1;

type Point = { blobs: string[]; doubles: number[] };

export const budgetApp = (db: D1Database, points: Point[] = []) => {
  const env = {
    DB: db,
    APP_ORIGIN: "https://app.test",
    PLAID_CLIENT_ID: "client-id",
    PLAID_SECRET: "secret",
    PLAID_ENV: "sandbox",
    PLAID_TOKEN_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
    METRICS: { writeDataPoint: (p: Point) => void points.push(p) },
  } as unknown as Env;
  const app = buildApp(env, () => ({ verify: async () => true }));
  return (scenario: Omit<Scenario, "route">) =>
    app.request(
      scenario.url,
      {
        method: scenario.method,
        headers: {
          "content-type": "application/json",
          "cf-access-jwt-assertion": "synthetic",
          "sec-fetch-site": "same-origin",
        },
        body: scenario.body === undefined ? null : JSON.stringify(scenario.body),
      },
      env,
    );
};

export const measureApp = async () => {
  const db = testD1();
  await seedLedger(db);
  const stats: RowStats = { rowsRead: 0, rowsWritten: 0 };
  const points: Point[] = [];
  const send = budgetApp(rowStatsD1(db, stats), points);
  return async (scenario: Scenario): Promise<Measured> => {
    stats.rowsRead = 0;
    stats.rowsWritten = 0;
    points.length = 0;
    const res = await send(scenario);
    await res.arrayBuffer();
    const point = points[0];
    return {
      route: point?.blobs[ROUTE_BLOB] ?? scenario.route,
      status: res.status,
      queries: point?.doubles[QUERIES] ?? 0,
      rowsRead: stats.rowsRead,
      rowsWritten: stats.rowsWritten,
    };
  };
};
