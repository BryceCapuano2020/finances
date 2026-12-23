import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getReference } from "./tools/read/reference.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const NOW = new Date("2030-02-01T12:00:00Z");

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([makeCategory({ id: "move", name: "Move", kind: "transfer" })]);
  const at = (id: string, merchant: string, extra: object = {}) =>
    makeTransaction({ id, date: "2030-01-20", merchant, amountCents: -700, ...extra });
  await f.ledger.upsertTransactions([
    at("moved", "Zed Move", { categoryId: "move" }),
    at("plaid:waiting", "Zed Fuel", { pending: true, date: "2030-01-19" }),
    at("monarch:posted", "Zed Fuel"),
    at("shop", "Zed Shop"),
    at("annex", "Zed Shop Annex"),
  ]);
  const search = async (args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(searchTransactions, args, ctx);
    return data.rows as { id: string; merchant: string; source_merchant?: string }[];
  };
  const ids = async (args: object) => (await search(args)).map((r) => r.id).sort();
  return { f, search, ids };
};

describe("the transaction list, as the screen shows it", () => {
  it("leaves transfers out of In and Out, and keeps them otherwise", async () => {
    const { ids } = await setup();
    expect(await ids({ text: "Zed", direction: "out" })).toEqual([
      "annex",
      "monarch:posted",
      "shop",
    ]);
    expect(await ids({ text: "Zed" })).toContain("moved");
  });

  it("does not list a pending row whose posted copy is there, unless asked by id", async () => {
    const { ids } = await setup();
    expect(await ids({ text: "Zed Fuel" })).toEqual(["monarch:posted"]);
    expect(await ids({ ids: ["plaid:waiting"] })).toEqual(["plaid:waiting"]);
  });

  it("lists a pending row when the search leaves its posted copy out", async () => {
    const { f, ids } = await setup();
    await f.call("update_transactions", { ids: ["plaid:waiting"], set: { notes: "roadtrip" } });
    expect(await ids({ text: "roadtrip" })).toEqual(["plaid:waiting"]);
    expect(await ids({ to: "2030-01-19", text: "Zed" })).toEqual(["plaid:waiting"]);
    const out = await f.call("update_transactions", {
      query: { text: "roadtrip" },
      set: { reviewed: true },
    });
    expect(out.ok).toBe(true);
  });

  it("edits by query only the rows it lists", async () => {
    const { f } = await setup();
    const out = await f.call("update_transactions", {
      query: { text: "Zed", direction: "out" },
      set: { notes: "seen" },
    });
    const noted = out.ok ? out.value.rows.map((r) => String(r.entity_id)) : [];
    expect(noted.filter((id) => !/^t\d$/.test(id)).sort()).toEqual([
      "annex",
      "monarch:posted",
      "shop",
    ]);
  });

  it("finds one merchant exactly, under its bank name or its new one", async () => {
    const { f, ids, search } = await setup();
    expect(await ids({ merchant: "Zed Shop" })).toEqual(["shop"]);
    await f.call("update_transactions", { ids: ["shop"], set: { merchant: "Corner" } });
    expect(await ids({ merchant: "Zed Shop" })).toEqual(["shop"]);
    expect(await ids({ merchant: "Corner" })).toEqual(["shop"]);
    expect(await search({ merchant: "Corner" })).toMatchObject([
      { merchant: "Corner", source_merchant: "Zed Shop" },
    ]);
    await f.call("update_transactions", { ids: ["annex"], set: { merchant: "Zed Shop" } });
    expect(await ids({ merchant: "Zed Shop" })).toEqual(["shop"]);
  });
});

describe("a saved filter", () => {
  it("reads back in the words save_saved_filter takes", async () => {
    const { f } = await setup();
    const query = {
      text: "Zed",
      min_cents: 100,
      max_cents: 900,
      direction: "out",
      reviewed: false,
      account: ["a1"],
      category: ["c1"],
      tag: [f.tagId],
    };
    await f.call("save_saved_filter", { name: "Mine", query });
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getReference, { sections: ["saved_filters"] }, ctx);
    const [read] = data.saved_filters as { query: object }[];
    expect(read?.query).toEqual(query);
    const again = await f.call("save_saved_filter", { name: "Again", query: read?.query });
    expect(again.ok).toBe(true);
    const stored = await f.ledger.savedFilters();
    expect(stored[0]?.query).toEqual(stored[1]?.query);
  });
});

describe("a payback already linked elsewhere", () => {
  it("says to pass replace", async () => {
    const { f } = await setup();
    const link = (charge_id: string) =>
      f.call("link_transactions", { kind: "payback", action: "link", charge_id, payback_id: "t4" });
    expect((await link("shop")).ok).toBe(true);
    const second = await link("annex");
    expect(second.ok ? "" : second.error.fix).toContain("replace: true");
  });
});

describe("an account name", () => {
  it("has one length limit for the app and the tool", async () => {
    const { f } = await setup();
    const env = { DB: f.db, APP_ORIGIN: "https://app.test" } as unknown as Env;
    const app = buildApp(env, () => ({ verify: async () => true }));
    const rename = async (userName: string) => {
      const res = await app.request(
        "/api/accounts/a3",
        {
          method: "PATCH",
          headers: {
            "cf-access-jwt-assertion": "t",
            origin: "https://app.test",
            "content-type": "application/json",
          },
          body: JSON.stringify({ userName }),
        },
        env,
      );
      return res.status;
    };
    expect(await rename("n".repeat(100))).toBe(200);
    expect(await rename("n".repeat(101))).toBe(400);
  });
});
