import { estimateTokens, MAX_RESULT_TOKENS } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { testWorker } from "../../test/mcp-worker.ts";
import { dataRoutes } from "../data/routes.ts";
import { d1Ledger } from "../db/ledger.ts";
import type { ConnectionInfo, ToolDef } from "./contract.ts";
import { TOOLS } from "./registry.ts";
import { exportData } from "./tools/data/export.ts";

interface Page {
  tables?: Record<string, unknown[]>;
  text?: string;
  next_cursor: string | null;
}

const rowsOf = (count: number, notes = "x".repeat(300)) =>
  Array.from({ length: count }, (_, i) =>
    makeTransaction({ id: `x${String(i).padStart(4, "0")}`, categoryId: null, notes }),
  );

const setup = async (rows = 0) => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions(rowsOf(rows));
  const route = async (file: string) =>
    (await dataRoutes().request(`/${file}`, {}, { DB: f.db })).text();
  const read = async (args: object, accountIds?: ConnectionInfo["accountIds"]) => {
    const { ctx } = testContext({ db: f.db, ...(accountIds ? { accountIds } : {}) });
    return (await call(exportData as ToolDef, args, ctx)) as any;
  };
  const pages = async (args: object = {}) => {
    const all: Page[] = [];
    let cursor: string | null = null;
    do {
      const out = await read({ ...args, ...(cursor ? { cursor } : {}) });
      expect(out.isError).toBeFalsy();
      all.push(out.data);
      cursor = out.data.next_cursor;
    } while (cursor);
    return all;
  };
  return { f, route, read, pages };
};

const joined = (pages: Page[]) => {
  const tables: Record<string, unknown[]> = {};
  for (const page of pages)
    for (const [name, rows] of Object.entries(page.tables ?? {})) {
      tables[name] ??= [];
      tables[name].push(...rows);
    }
  return tables;
};

const download = async (route: (file: string) => Promise<string>) => {
  const {
    mcp_usage: _u,
    mcp_connections: _c,
    ...tables
  } = JSON.parse(await route("export.json")).tables;
  return tables;
};

describe("export_data", () => {
  it("is the one read tool named for export", () => {
    const named = TOOLS.filter((t) => t.name.includes("export")).map((t) => t.name);
    expect(named).toEqual(["export_data"]);
  });

  it("joins to the app's download without assistant connections and usage", async () => {
    const { route, pages } = await setup(3);
    expect(joined(await pages())).toEqual(await download(route));
  });

  it("fills each page by size up to what one reply holds", async () => {
    const { route, pages } = await setup(900);
    const all = await pages();
    expect(all.length).toBeGreaterThan(3);
    for (const page of all) expect(estimateTokens(page)).toBeLessThanOrEqual(MAX_RESULT_TOKENS);
    for (const page of all.slice(0, -1))
      expect(JSON.stringify(page).length).toBeGreaterThan(60_000);
    expect(joined(all)).toEqual(await download(route));
  });

  it("sends a row too large for one reply whole and alone", async () => {
    const { f, route, pages } = await setup(3);
    await f.ledger.upsertTransactions(rowsOf(1, "y".repeat(90_000)));
    expect(joined(await pages())).toEqual(await download(route));
  });

  it("joins every page through the real server", async () => {
    const w = await testWorker();
    await d1Ledger(w.env.DB).upsertTransactions(rowsOf(600));
    const { access_token } = await w.tokenFor("ledger:read");
    const client = await w.connect(access_token, { pin: "2026-07-28" });
    const all: Page[] = [];
    let cursor: string | null = null;
    do {
      const args: Record<string, string> = cursor ? { cursor } : {};
      const out = await client.callTool({ name: "export_data", arguments: args });
      expect(out.isError ? out.content : null).toBeNull();
      const page = out.structuredContent as unknown as Page;
      all.push(page);
      cursor = page.next_cursor;
    } while (cursor);
    expect(joined(all).transactions).toHaveLength(600);
  });

  it("returns the CSV file the app downloads, in whole characters", async () => {
    const { f, route, pages } = await setup(900);
    await f.ledger.upsertTransactions([
      ...rowsOf(1, `a${"😀".repeat(40_000)}`),
      makeTransaction({ id: "odd", categoryId: null, notes: "\u0001".repeat(40_000) }),
    ]);
    const all = await pages({ format: "csv" });
    const whole = (text = "") => new TextDecoder().decode(new TextEncoder().encode(text));
    for (const page of all) expect(whole(page.text)).toBe(page.text);
    expect(all.map((p) => p.text).join("")).toBe(await route("transactions.csv"));
  });

  it("refuses a bad cursor, and a CSV cursor once the data changed", async () => {
    const { f, read } = await setup(900);
    for (const args of [{ cursor: "nowhere:1" }, { format: "csv", cursor: "12" }])
      expect((await read(args)).data.error.code).toBe("invalid_input");
    const { data } = await read({ format: "csv" });
    await f.ledger.upsertTransactions([makeTransaction({ id: "late" })]);
    const late = await read({ format: "csv", cursor: data.next_cursor });
    expect(late.data.error.code).toBe("stale");
  });

  it("is not for a connection limited to some accounts", async () => {
    const { read } = await setup();
    for (const format of ["json", "csv"])
      expect((await read({ format }, ["a1"])).data.error.code).toBe("account_not_allowed");
  });
});
