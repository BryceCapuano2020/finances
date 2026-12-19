import { test } from "@playwright/test";
import { defineWealthTouchTests } from "./wealthTouchSuite.ts";

test.use({ browserName: "webkit" });

defineWealthTouchTests();
