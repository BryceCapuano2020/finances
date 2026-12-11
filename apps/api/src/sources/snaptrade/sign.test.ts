import { expect, it } from "vitest";
import { sign } from "./sign.ts";

it("sorts keys deeply", async () => {
  const signature = await sign("test-consumer-key", "/symbols", "a=1", {
    b: { d: 1, c: [{ z: 1, y: 2 }] },
    a: 0,
  });
  expect(signature).toBe("l0PVNxXJEj1F6ZT6PkornnguS/xeqhLpROJ4U0ViiZY=");
});

it("signs a null content for empty bodies", async () => {
  const expected = "UF095Z5SHmITEjpdnflap03mVR33QOqsIdRYI293IBs=";
  expect(await sign("test-consumer-key", "/accounts/all", "q", undefined)).toBe(expected);
  expect(await sign("test-consumer-key", "/accounts/all", "q", {})).toBe(expected);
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
