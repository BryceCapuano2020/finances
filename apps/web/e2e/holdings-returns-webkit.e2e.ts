import { test } from "@playwright/test";
import { defineHoldingsReturnsTests } from "./holdingsReturnsSuite.ts";

test.use({ browserName: "webkit" });

defineHoldingsReturnsTests();
