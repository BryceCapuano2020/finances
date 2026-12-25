import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { testWorker } from "../../../test/mcp-worker.ts";

let w: Awaited<ReturnType<typeof testWorker>>;
beforeEach(async () => {
  w = await testWorker();
});

const authorized = async () => {
  const clientId = await w.register();
  const verifier = randomBytes(32).toString("base64url");
  const res = await w.call(
    `/oauth/authorize?${w.authorizeQuery(clientId, "ledger:read", verifier)}`,
  );
  const location = res.headers.get("location") ?? "";
  return (proof = verifier) => w.exchange(clientId, location, proof);
};

describe("authorization code exchange", () => {
  it("gives tokens to only one of two requests sent at once", async () => {
    const exchange = await authorized();
    const results = await Promise.allSettled([exchange(), exchange()]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("lets the code be used after a request with the wrong verifier", async () => {
    const exchange = await authorized();
    await expect(exchange("x".repeat(43))).rejects.toThrow("token 400");
    await expect(exchange()).resolves.toMatchObject({ scope: "ledger:read" });
  });
});
