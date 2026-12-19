import { test } from "@playwright/test";
import { defineSmokeTests } from "./smokeSuite.ts";

test.use({ browserName: "webkit" });

defineSmokeTests("webkit");
