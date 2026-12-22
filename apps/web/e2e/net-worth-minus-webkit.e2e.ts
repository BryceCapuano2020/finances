import { test } from "@playwright/test";
import { defineNetWorthMinusTests } from "./netWorthMinusSuite.ts";

test.use({ browserName: "webkit" });

defineNetWorthMinusTests();
