import { expect, test } from "@playwright/test";
import { rangeWritesUrlByReplace } from "./range-url-replace.ts";

test.use({ browserName: "webkit" });

test("WebKit writes a picked range to the URL by replace and a reload restores it", async ({
  page,
  browserName,
}) => {
  expect(browserName).toBe("webkit");
  await rangeWritesUrlByReplace(page);
});
