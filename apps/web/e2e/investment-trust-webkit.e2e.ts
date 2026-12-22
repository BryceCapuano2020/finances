import { test } from "@playwright/test";
import { defineInvestmentTrustTests } from "./investmentTrustSuite.ts";

test.use({ browserName: "webkit" });

defineInvestmentTrustTests();
