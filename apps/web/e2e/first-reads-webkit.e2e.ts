import { test } from "@playwright/test";
import { firstReadTests } from "./first-reads.ts";

test.use({ browserName: "webkit" });

firstReadTests();
