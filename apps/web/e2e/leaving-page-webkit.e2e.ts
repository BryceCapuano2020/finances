import { test } from "@playwright/test";
import { defineLeavingPageTests } from "./leavingPageSuite.ts";

test.use({ browserName: "webkit" });

defineLeavingPageTests("webkit");
