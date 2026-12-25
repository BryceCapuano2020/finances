import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testWorker } from "../../../test/mcp-worker.ts";
import { argsHash } from "../limits.ts";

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

  it("returns the tokens when the claim cannot be released", async () => {
    const exchange = await authorized();
    const prepare = w.env.DB.prepare.bind(w.env.DB);
    vi.spyOn(w.env.DB, "prepare").mockImplementation((sql) => {
      if (sql.startsWith("DELETE FROM mcp_code_claims")) throw new Error("synthetic D1 outage");
      return prepare(sql);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(exchange()).resolves.toMatchObject({ scope: "ledger:read" });
  });

  it("lets a browser client read the refusal", async () => {
    const request = () =>
      w.call("/oauth/token", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://agent.example.test",
        },
        body: "grant_type=authorization_code&code=synthetic",
      });
    const hold = w.env.DB.prepare(
      "INSERT INTO mcp_code_claims (code_hash, expires_at) VALUES (?, '2999-01-01')",
    );
    await hold.bind(await argsHash("authorization_code", "synthetic")).run();
    const res = await request();
    expect(await res.json()).toMatchObject({ error: "invalid_grant" });
    expect(res.headers.get("access-control-allow-origin")).toBe("https://agent.example.test");
  });
});
