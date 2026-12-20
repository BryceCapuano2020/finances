import { test } from "@playwright/test";
import { defineReviewSettleTests } from "./reviewSettleSuite.ts";

test.use({ browserName: "webkit" });

defineReviewSettleTests();
