import { expect, it } from "vitest";
import { canonicalPayload, sign } from "./sign.ts";

it("sorts keys deeply and nulls empty bodies", () => {
  expect(canonicalPayload("/symbols", "a=1", { b: { d: 1, c: [{ z: 1, y: 2 }] }, a: 0 })).toBe(
    '{"content":{"a":0,"b":{"c":[{"y":2,"z":1}],"d":1}},"path":"/symbols","query":"a=1"}',
  );
  expect(canonicalPayload("/accounts/all", "q", undefined)).toBe(
    '{"content":null,"path":"/accounts/all","query":"q"}',
  );
  expect(canonicalPayload("/p", "q", {})).toBe('{"content":null,"path":"/p","query":"q"}');
});

it("matches a known HMAC-SHA256 vector", async () => {
  const signature = await sign(
    "test-consumer-key",
    "/symbols",
    "clientId=TEST&timestamp=1700000000",
    { substring: "AAPL" },
  );
  expect(signature).toBe("R45BSd/IycNV/Db76+vvV/cM0YbIhBzTwok3yQO7udU=");
});
