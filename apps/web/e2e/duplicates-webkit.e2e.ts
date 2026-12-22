import { test } from "@playwright/test";
import { defineDuplicatesTests } from "./duplicatesSuite.ts";

test.use({ browserName: "webkit" });

defineDuplicatesTests("webkit");
