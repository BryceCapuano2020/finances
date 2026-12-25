import { expect, it } from "vitest";
import { testWorker } from "../../test/mcp-worker.ts";

const worker = () =>
  testWorker({ ACCESS_TEAM_DOMAIN: "team.example.test", ACCESS_AUD: "aud" }, false);

it.each([
  ["/mcp", 401],
  ["/oauth/token", 405],
  ["/oauth/register", 405],
  ["/.well-known/oauth-authorization-server", 200],
  ["/.well-known/oauth-protected-resource/mcp", 200],
])("answers %s with %i to a caller with no sign-in, as the runbook expects", async (path, code) => {
  const w = await worker();
  expect((await w.call(path)).status).toBe(code);
});

it.each(["/oauth/authorize", "/api/accounts", "/api/connections"])(
  "refuses %s without a sign-in even if the wall in front were open",
  async (path) => {
    const w = await worker();
    expect((await w.call(path)).status).toBe(401);
  },
);
