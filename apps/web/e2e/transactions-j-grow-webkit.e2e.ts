import { test } from "@playwright/test";
import { defineJGrowTests } from "./transactionsJGrowSuite.ts";

test.use({ browserName: "webkit" });

defineJGrowTests("webkit");
