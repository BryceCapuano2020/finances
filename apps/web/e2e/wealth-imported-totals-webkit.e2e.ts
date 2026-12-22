import { test } from "@playwright/test";
import { defineImportedTotalsTests } from "./wealthImportedTotalsSuite.ts";

test.use({ browserName: "webkit" });

defineImportedTotalsTests();
