import { test } from "@playwright/test";
import { defineReplacedFocusTests } from "./replacedFocusSuite.ts";

test.use({ browserName: "webkit" });

defineReplacedFocusTests();
