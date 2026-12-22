import { test } from "@playwright/test";
import { defineNeverPostedTests } from "./neverPostedSuite.ts";

test.use({ browserName: "webkit" });

defineNeverPostedTests();
