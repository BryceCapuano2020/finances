import { test } from "@playwright/test";
import { defineNetWorthChangeTests } from "./networthChangeSuite.ts";

test.use({ browserName: "webkit" });

defineNetWorthChangeTests();
