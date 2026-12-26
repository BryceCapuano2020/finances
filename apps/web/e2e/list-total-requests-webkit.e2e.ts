import { test } from "@playwright/test";
import { defineListTotalRequestTests } from "./listTotalRequestsSuite.ts";

test.use({ browserName: "webkit" });

defineListTotalRequestTests();
