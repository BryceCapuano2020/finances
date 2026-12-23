import { test } from "@playwright/test";
import { defineReviewLeaveSavingTests } from "./reviewLeaveSavingSuite.ts";

test.use({ browserName: "webkit" });

defineReviewLeaveSavingTests();
