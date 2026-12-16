import { historyStart } from "@finances/core";
import { READ_TOOLS } from "../../src/mcp/tools/read/index.ts";
import { testD1 } from "../d1.ts";
import { testContext } from "../mcp.ts";
import { call } from "../mcp-read.ts";
import { budgetApp } from "./measure.ts";
import { seedVolume, VOLUME_LAST_DAY } from "./seed-volume.ts";

const LAST = VOLUME_LAST_DAY;
const YEAR = `from=2030-01-01&to=${LAST}`;
const PAGE = `from=2000-01-01&to=${LAST}&limit=500`;

export const VOLUME_ROUTES: Record<string, string> = {
  snapshot: `/api/snapshot?from=${historyStart(LAST)}&to=${LAST}`,
  insights: "/api/insights",
  "sync-status": "/api/sync-status",
  "net-worth": `/api/net-worth?from=2000-01-01&to=${LAST}`,
  "plaid/items": "/api/plaid/items",
  "saved-filters": "/api/saved-filters",
  "transactions first page": `/api/transactions?${PAGE}`,
  "transactions cursor page": `/api/transactions?${PAGE}&before=2028-06-15|vol-txn-025000`,
  "transactions last page": `/api/transactions?${PAGE}&before=2026-02-01|vol-txn-000850`,
  "transactions search": `/api/transactions?${PAGE}&text=merchant%2012`,
  "transactions account": `/api/transactions?${PAGE}&accountIds=vol-acct-3`,
  "transactions category": `/api/transactions?${PAGE}&categoryIds=vol-cat-5`,
  "activity first page": "/api/changes?limit=50",
  "activity cursor page": "/api/changes?limit=50&before=2500",
  "activity object": "/api/changes?limit=50&object=merchant&id=Volume%20Merchant",
  "account-history": `/api/account-history?${YEAR}`,
  "investments/performance": `/api/investments/performance?${YEAR}`,
  accounts: "/api/accounts",
  rules: "/api/rules",
  tags: "/api/tags",
  preferences: "/api/preferences",
  "budget-settings": "/api/budget-settings",
  "recurring/decisions": "/api/recurring/decisions",
  connections: "/api/connections",
};

export const VOLUME_TOOLS: Record<string, unknown> = {
  list_accounts: {},
  list_changes: {},
  search_transactions: {},
};

const median = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const timed = async (run: () => Promise<number>, runs: number) => {
  await run();
  const times: number[] = [];
  let bytes = 0;
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    bytes = await run();
    times.push(performance.now() - start);
  }
  return { ms: median(times), bytes };
};

export interface Timing {
  name: string;
  ms: number;
  bytes: number;
}

export const volumeTimings = async (runs: number): Promise<Timing[]> => {
  const db = testD1();
  await seedVolume(db);
  const send = budgetApp(db);
  const { ctx } = testContext({ db, now: new Date(`${LAST}T12:00:00Z`) });
  const out: Timing[] = [];
  for (const [name, url] of Object.entries(VOLUME_ROUTES)) {
    const result = await timed(async () => {
      const res = await send({ method: "GET", url });
      if (res.status >= 300) throw new Error(`${name} answered ${res.status}`);
      return (await res.arrayBuffer()).byteLength;
    }, runs);
    out.push({ name, ...result });
  }
  for (const [name, input] of Object.entries(VOLUME_TOOLS)) {
    const tool = READ_TOOLS.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const result = await timed(async () => {
      const answer = await call(tool, input, ctx);
      if (answer.isError) throw new Error(`${name} failed: ${answer.content[0].text}`);
      return answer.content[0].text.length;
    }, runs);
    out.push({ name: `mcp ${name}`, ...result });
  }
  return out;
};
