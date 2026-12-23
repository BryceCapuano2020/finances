import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";

const KINDS = ["income", "expense", "transfer"] as const;

const ledger = async (kind: (typeof KINDS)[number]) => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([
    makeCategory({
      id: "k",
      name: "Kept",
      group: "Food",
      kind,
      variability: kind === "expense" ? "flexible" : null,
      rollover: kind === "expense",
    }),
  ]);
  const rows = async () =>
    (
      await f.db
        .prepare(
          "SELECT name, grp, kind, variability, rollover, emoji, disabled FROM categories ORDER BY name, grp",
        )
        .all()
    ).results;
  return { f, rows };
};

const viaRoute = async (
  kind: (typeof KINDS)[number],
  method: string,
  path: string,
  body: object,
) => {
  const { f, rows } = await ledger(kind);
  const env = { DB: f.db, APP_ORIGIN: "https://app.test" } as unknown as Env;
  const res = await buildApp(env, () => ({ verify: async () => true })).request(
    path,
    {
      method,
      headers: {
        origin: "https://app.test",
        "cf-access-jwt-assertion": "t",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
    env,
  );
  expect(res.ok).toBe(true);
  return rows();
};

const viaTool = async (kind: (typeof KINDS)[number], args: object) => {
  const { f, rows } = await ledger(kind);
  const out = await f.call("save_category", args);
  expect(out).toMatchObject({ ok: true });
  return rows();
};

const EXTRAS = [
  {},
  { variability: null },
  { variability: "fixed" },
  { rollover: true },
  { group: "  food " },
  { name: "  Padded  " },
  { disabled: true },
];

describe("a category saved by the app's route and by save_category", () => {
  it.each(KINDS)("is created alike as %s with every optional field", async (kind) => {
    for (const extra of EXTRAS) {
      const body = { name: "Hobbies", group: "Fun", kind, ...extra };
      expect(await viaTool("expense", body), JSON.stringify(body)).toEqual(
        await viaRoute("expense", "POST", "/api/categories", body),
      );
    }
  });

  it.each(KINDS)("is edited alike from %s by every partial body", async (from) => {
    const bodies = [...EXTRAS.slice(1), ...KINDS.map((kind) => ({ kind })), { name: "Other" }];
    for (const body of bodies) {
      expect(await viaTool(from, { id: "k", ...body }), JSON.stringify(body)).toEqual(
        await viaRoute(from, "PATCH", "/api/categories/k", body),
      );
    }
  });

  it("is flexible when new and clears rollover when it stops being spending", async () => {
    const created = await viaRoute("expense", "POST", "/api/categories", {
      name: "Hobbies",
      group: "food",
      kind: "expense",
    });
    expect(created).toContainEqual(
      expect.objectContaining({ name: "Hobbies", grp: "Food", variability: "flexible" }),
    );
    const moved = await viaRoute("expense", "PATCH", "/api/categories/k", { kind: "transfer" });
    expect(moved).toContainEqual(
      expect.objectContaining({ name: "Kept", variability: null, rollover: 0 }),
    );
  });
});
