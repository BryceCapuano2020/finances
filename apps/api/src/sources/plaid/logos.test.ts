import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidEnv, plaidLedger, TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { plaidItems } from "./items.ts";
import { institutionLogos } from "./logos.ts";
import { plaidRoutes } from "./routes.ts";
import { plaidSource } from "./source.ts";
import { tokenVault } from "./vault.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = async () => {
  const db = testD1();
  const fake = fakePlaid({
    "/item/get": {
      item: { item_id: "item-1", institution_id: "ins_test", products: ["transactions"] },
    },
    "/institutions/get_by_id": { institution: { logo: "TESTLOGO" } },
    "/institutions/search": (body: Record<string, unknown>) => ({
      institutions: body.query === "Imported Credit Union" ? [{ logo: "SEARCHLOGO" }] : [{}],
    }),
  });
  await plaidItems(db, await tokenVault(TOKEN_KEY)).add(
    "item-1",
    "Test Bank",
    "access-secret-1",
    "2030-11-01T00:00:00Z",
  );
  const { ledger } = plaidLedger(db);
  await ledger.upsertAccounts([
    {
      id: "monarch:a",
      source: "monarch",
      externalId: "a",
      name: "CHECKING PLUS (...1234)",
      institution: "Imported Credit Union",
      type: "cash",
      subtype: "",
      balanceCents: 100,
      updatedAt: "2030-11-01T00:00:00Z",
    },
    {
      id: "monarch:b",
      source: "monarch",
      externalId: "b",
      name: "Brokerage Account (...a1b2)",
      institution: "Unlisted Broker",
      type: "investment",
      subtype: "",
      balanceCents: 100,
      updatedAt: "2030-11-01T00:00:00Z",
    },
  ]);
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => NOW });
  return { db, fake, ledger, source };
};

it("stores the Plaid logo for linked items and a search match for the rest", async () => {
  const { db, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  expect(await institutionLogos(db).urls()).toEqual({
    "Test Bank": "data:image/png;base64,TESTLOGO",
    "Imported Credit Union": "data:image/png;base64,SEARCHLOGO",
  });
});

it("looks each institution up once, including ones with no logo", async () => {
  const { db, fake, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  await source.sync(ledger, "2030-10-01");
  const lookups = fake.seen.filter((s) => s.path.startsWith("/institutions/"));
  expect(lookups.map((s) => s.path).sort()).toEqual([
    "/institutions/get_by_id",
    "/institutions/search",
    "/institutions/search",
  ]);
  expect(await institutionLogos(db).checked()).toEqual(
    new Set(["Test Bank", "Imported Credit Union", "Unlisted Broker"]),
  );
});

it("serves the cached logos", async () => {
  const { db, ledger, source } = await setup();
  await source.sync(ledger, "2030-10-01");
  const res = await plaidRoutes().request("/logos", {}, plaidEnv(db));
  expect(await res.json()).toMatchObject({ "Test Bank": "data:image/png;base64,TESTLOGO" });
});
