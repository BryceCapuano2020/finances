import { describe, expect, it } from "vitest";
import { SOME, writeFixture } from "../../test/mcp/write-fixture.ts";

const found = async (w: Awaited<ReturnType<typeof writeFixture>>, args: object, grant = {}) => {
  const out = (await w.call("search_transactions", args, grant)) as unknown as {
    ok: boolean;
    value: { rows: { id: string }[]; spent_total_cents: number };
  };
  return { ids: out.value.rows.map((r) => r.id).sort(), spent: out.value.spent_total_cents };
};

describe("except", () => {
  it("leaves out categories, accounts, tags and merchants in a search", async () => {
    const w = await writeFixture();
    const all = (await found(w, {})).ids;
    const without = async (args: object) => {
      const { ids } = await found(w, args);
      return all.filter((id) => !ids.includes(id));
    };
    expect(await without({ except_account: ["a2"] })).toEqual(["t3", "t5"]);
    expect(await without({ except_tag: ["Trip"] })).toEqual(["t1"]);
    expect(await without({ except_merchants: ["Friend"] })).toEqual(["t4", "t5"]);
    expect((await found(w, { merchants: ["Friend"] })).ids).toEqual(["t4", "t5"]);
    expect((await found(w, { except_category: ["Uncategorized"] })).ids).not.toContain("t1");
    expect((await found(w, { except_category: ["Household"] })).ids).toContain("t1");
  });

  it("totals only what is left, in a counted month too", async () => {
    const w = await writeFixture();
    const some = await found(w, { except_category: ["Uncategorized"] });
    const month = await found(w, {
      except_category: ["Uncategorized"],
      counted_month: "2030-01",
    });
    const picked = await found(w, { category: ["c1", "c2"] });
    expect(some.spent).toBe(picked.spent);
    expect(month.ids).not.toContain("t1");
  });

  it("saves a filter that keeps the except lists", async () => {
    const w = await writeFixture();
    const saved = await w.call("save_saved_filter", {
      name: "Most",
      query: { except_category: ["Household"], except_account: ["a2"], except_merchants: ["Cafe"] },
    });
    expect(saved).toMatchObject({ ok: true });
    expect((await w.ledger.savedFilters())[0]?.query).toEqual({
      exceptCategoryIds: ["c2"],
      exceptAccountIds: ["a2"],
      exceptMerchants: ["Cafe"],
    });
    const listed = (await w.call("get_reference", { sections: ["saved_filters"] })) as unknown;
    expect(JSON.stringify(listed)).toContain('"except_category":["c2"]');
  });

  it("saves a filter without uncategorized, and saves it again", async () => {
    const w = await writeFixture();
    const query = { except_category: ["Uncategorized"] };
    expect(await w.call("save_saved_filter", { name: "Filed", query })).toMatchObject({ ok: true });
    const [saved] = await w.ledger.savedFilters();
    expect(saved?.query).toEqual({ exceptCategoryIds: [""] });
    const again = { id: saved?.id, query: { except_category: [""] } };
    expect(await w.call("save_saved_filter", again)).toMatchObject({ ok: true });
  });

  it("hides accounts outside a limited connection from a saved except list", async () => {
    const w = await writeFixture();
    await w.call("save_saved_filter", { name: "No card", query: { except_account: ["a2"] } });
    const listed = await w.call("get_reference", { sections: ["saved_filters"] }, SOME);
    expect(JSON.stringify(listed)).not.toContain('"a2"');
    const [filter] = await w.ledger.savedFilters();
    expect(
      await w.call("delete_item", { kind: "saved_filter", id: filter?.id }, SOME),
    ).toMatchObject({ ok: false });
  });
});
