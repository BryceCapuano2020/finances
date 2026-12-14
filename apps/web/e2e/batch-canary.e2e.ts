import { expect, test } from "@playwright/test";

test("batch canary fails on purpose", () => {
  expect(1).toBe(2);
});
