import { test } from "@playwright/test";
import { defineActivityRunTests } from "./activityRunSuite.ts";

test.use({ browserName: "webkit" });

defineActivityRunTests();
