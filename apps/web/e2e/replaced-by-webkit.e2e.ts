import { test } from "@playwright/test";
import { defineReplacedByTests } from "./replacedBySuite.ts";

test.use({ browserName: "webkit" });

defineReplacedByTests();
