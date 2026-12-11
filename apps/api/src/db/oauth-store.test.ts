import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { oauthStore } from "./oauth-store.ts";

it("returns null before anything is saved", async () => {
  expect(await oauthStore(testD1(), "monarch").read()).toBeNull();
});

it("round-trips a record per provider", async () => {
  const db = testD1();
  const monarch = oauthStore(db, "monarch");
  await monarch.write(
    { client: { clientId: "c1" }, tokens: null, pkceVerifier: "v", state: "s" },
    "2030-01-01T00:00:00Z",
  );
  await monarch.write(
    { client: { clientId: "c1" }, tokens: { accessToken: "a" }, pkceVerifier: null, state: null },
    "2030-01-02T00:00:00Z",
  );
  expect(await monarch.read()).toEqual({
    client: { clientId: "c1" },
    tokens: { accessToken: "a" },
    pkceVerifier: null,
    state: null,
  });
  expect(await oauthStore(db, "snaptrade").read()).toBeNull();
});
