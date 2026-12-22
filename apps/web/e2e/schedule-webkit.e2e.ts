import { test } from "@playwright/test";
import { defineScheduleTests } from "./scheduleSuite.ts";

test.use({ browserName: "webkit" });

defineScheduleTests("webkit");
