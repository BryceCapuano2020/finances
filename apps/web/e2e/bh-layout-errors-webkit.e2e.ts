import { test } from "@playwright/test";
import { defineLayoutErrorTests } from "./bhLayoutErrorsSuite.ts";

test.use({ browserName: "webkit" });

defineLayoutErrorTests("webkit");
