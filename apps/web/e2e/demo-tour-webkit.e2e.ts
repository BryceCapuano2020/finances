import { test } from "@playwright/test";
import { defineDemoTourTests } from "./demoTourSuite.ts";

test.use({ browserName: "webkit" });

defineDemoTourTests();
