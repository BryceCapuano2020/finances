import { expect, it } from "vitest";
import { makeCategory } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";

it("refuses a category name that exists, whatever its case", async () => {
  const f = await writeFixture();
  expect(await f.call("save_category", { name: " groceries " })).toMatchObject({
    ok: false,
    error: { code: "invalid_input", message: "A category named Groceries exists" },
  });
  expect(await f.call("save_category", { id: "c2", name: "GROCERIES" })).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
  expect((await f.call("save_category", { id: "c1", name: "groceries" })).ok).toBe(true);
});

it("refuses a tag name that exists, whatever its case", async () => {
  const f = await writeFixture();
  expect(await f.call("save_tag", { name: "TRIP" })).toMatchObject({
    ok: false,
    error: { code: "invalid_input", message: "A tag named Trip exists" },
  });
});

it("answers an ambiguous name with each candidate's id and name", async () => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([makeCategory({ id: "c3", name: "groceries" })]);
  expect(
    await f.call("update_transactions", { ids: ["t1"], set: { category: "Groceries" } }),
  ).toMatchObject({
    ok: false,
    error: {
      code: "ambiguous_name",
      candidates: [
        { id: "c1", name: "Groceries" },
        { id: "c3", name: "groceries" },
      ],
    },
  });
});

it("answers an unknown stream or insight key with not_found and the closest keys", async () => {
  const f = await writeFixture();
  const start = await f.dump();
  expect(
    await f.call("decide", { recurring: { stream_key: "gym", decision: "rejected" } }),
  ).toMatchObject({ ok: false, error: { code: "not_found", closest: ["gym|"] } });
  expect(await f.call("decide", { insight: { key: "i9" } })).toMatchObject({
    ok: false,
    error: { code: "not_found", closest: ["i0"] },
  });
  expect(await f.dump()).toEqual(start);
});

it("points a missing account to list_accounts and a missing tag to save_tag", async () => {
  const f = await writeFixture();
  const account = await f.call("update_account", { account: "Nowhere", hidden: true });
  expect(account.ok ? "" : account.error.fix).toContain("list_accounts");
  const tag = await f.call("update_transactions", { ids: ["t1"], set: { add_tags: ["Nope"] } });
  expect(tag).toMatchObject({ ok: false, error: { message: "No tag named Nope" } });
  expect(tag.ok ? "" : tag.error.fix).toContain("save_tag");
});
