import { test } from "@playwright/test";
import { rangeWritesUrlByReplace } from "./range-url-replace.ts";

test("picking a range writes it to the URL by replace and a reload restores it", async ({
  page,
}) => {
  await rangeWritesUrlByReplace(page);
});
