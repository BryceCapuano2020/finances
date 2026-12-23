import { accountDisplayName } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";

const notes = async (f: Awaited<ReturnType<typeof writeFixture>>) =>
  (await f.ledger.transactions({ limit: 100 }))
    .filter((t) => t.notes === "seen")
    .map((t) => t.id)
    .sort();

describe("update_transactions query takes the list's filters", () => {
  it("narrows to one merchant", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "m1", merchant: "Harbor Vault", rawDescription: "HARBOR VAULT" }),
      makeTransaction({ id: "m2", merchant: "Harbor Vault Annex", rawDescription: "ANNEX" }),
    ]);
    const out = await f.call("update_transactions", {
      query: { merchant: "Harbor Vault" },
      set: { notes: "seen" },
    });
    expect(out).toMatchObject({ ok: true });
    expect(await notes(f)).toEqual(["m1"]);
  });

  it("leaves closed accounts out when asked", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "open", accountId: "a1", merchant: "Harbor Vault" }),
      makeTransaction({ id: "shut", accountId: "a2", merchant: "Harbor Vault" }),
    ]);
    await f.db.prepare("UPDATE accounts SET closed_on = '2026-01-01' WHERE id = 'a2'").run();
    const out = await f.call("update_transactions", {
      query: { text: "Harbor", include_closed: false },
      set: { notes: "seen" },
    });
    expect(out).toMatchObject({ ok: true });
    expect(await notes(f)).toEqual(["open"]);
  });

  it("finds rows left unmatched, as search does", async () => {
    const f = await writeFixture();
    const out = await f.call("update_transactions", {
      query: { unmatched: true },
      set: { notes: "seen" },
    });
    expect(out).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("update_transactions query selects what search lists", () => {
  it("keeps a renamed posted row when a pending one carries the bank name", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "wait", merchant: "Zed Cafe", rawDescription: "ZED", pending: true }),
      makeTransaction({ id: "done", merchant: "Other Bank", rawDescription: "OTHER" }),
    ]);
    await f.call("update_transactions", { ids: ["done"], set: { merchant: "Zed Cafe" } });
    const query = { merchant: "Zed Cafe", reviewed: false };
    const listed = await f.call("search_transactions", query);
    const ids = (listed as any).value.rows.map((r: { id: string }) => r.id);
    expect(ids).toContain("done");
    const out = await f.call("update_transactions", { query, set: { notes: "seen" } });
    expect(out).toMatchObject({ ok: true });
    expect(await notes(f)).toEqual(ids.sort());
  });

  it("takes an account by the name the app shows", async () => {
    const f = await writeFixture();
    await f.db
      .prepare("UPDATE accounts SET mask = '4321', name = 'Sample Bank' WHERE id = 'a1'")
      .run();
    const account = (await f.ledger.accounts()).find((a) => a.id === "a1");
    const query = { account: [accountDisplayName(account as never)] };
    expect(await f.call("search_transactions", query)).toMatchObject({ ok: true });
    const out = await f.call("update_transactions", { query, set: { notes: "seen" } });
    expect(out).toMatchObject({ ok: true });
  });
});

describe("save_saved_filter", () => {
  it("saves a filter again after its tag is deleted", async () => {
    const f = await writeFixture();
    await f.call("save_tag", { name: "Trip" });
    await f.call("save_saved_filter", { name: "Away", query: { tag: ["Trip"] } });
    const [filter] = await f.ledger.savedFilters();
    const [tag] = await f.ledger.tags();
    await f.call("delete_item", { kind: "tag", id: tag?.id });
    const out = await f.call("save_saved_filter", {
      id: filter?.id,
      query: { tag: [tag?.id], text: "hotel" },
    });
    expect(out).toMatchObject({ ok: true });
    expect((await f.ledger.savedFilters())[0]?.query).toEqual({
      tagIds: [tag?.id],
      text: "hotel",
    });
  });

  it("still refuses an id the filter never held", async () => {
    const f = await writeFixture();
    await f.call("save_saved_filter", { name: "Away", query: { text: "a" } });
    const [filter] = await f.ledger.savedFilters();
    expect(
      await f.call("save_saved_filter", { id: filter?.id, query: { tag: ["manual:gone"] } }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});
