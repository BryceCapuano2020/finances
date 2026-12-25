import { UnsecuredJWT } from "jose";
import { expect, it } from "vitest";
import { accessAsker, envFor, userFor } from "./asker.ts";

const token = (claims: Record<string, unknown>) => new UnsecuredJWT(claims).encode();

it.each([
  [token({ email: "someone@example.test" }), { by: "email", email: "someone@example.test" }],
  [token({ common_name: "abc.access" }), { by: "service-token" }],
  [token({ email: "", common_name: "abc.access" }), { by: "service-token" }],
  [token({ email: 7 }), { by: "access" }],
  ["not-a-token", { by: "access" }],
  [undefined, { by: "access" }],
])("names who holds the Access token %#", (jwt, asker) => {
  expect(accessAsker(jwt)).toEqual(asker);
});

it("is one person for every way of asking, and leaves the bindings as they are", () => {
  const env = {};
  for (const by of ["access", "assistant", "bank", "cron"] as const)
    expect(userFor({ by })).toBe("owner");
  expect(envFor(env, userFor({ by: "cron" }))).toBe(env);
});
