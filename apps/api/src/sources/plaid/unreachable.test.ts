import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, plaidEnv, plaidLedger, seedItem } from "../../../test/plaid/fake.ts";
import { plaidRoutes } from "./routes.ts";
import { plaidService } from "./service.ts";

const offline: typeof fetch = async () => {
  throw new TypeError("fetch failed");
};

const BODY = { error: "PLAID_UNREACHABLE", message: "Plaid could not be reached" };

it.each(["/link-token", "/sandbox-item"])(
  "answers 502 JSON on %s when Plaid cannot be reached",
  async (path) => {
    const res = await plaidRoutes({ fetch: offline }).request(
      path,
      { method: "POST", body: JSON.stringify({ kind: "banking" }) },
      plaidEnv(testD1()),
      executionCtx().ctx,
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual(BODY);
  },
);

it("tells an assistant to retry rather than to reconnect the bank", async () => {
  const db = testD1();
  await seedItem(db);
  const { ledger } = plaidLedger(db);
  const service = plaidService(plaidEnv(db), { fetch: offline }, ledger);
  const outcome = await service.bankMatches("item-1");
  expect(outcome).toMatchObject({
    ok: false,
    error: { code: "conflict", message: "Plaid could not be reached", fix: "Retry in a minute" },
  });
});
