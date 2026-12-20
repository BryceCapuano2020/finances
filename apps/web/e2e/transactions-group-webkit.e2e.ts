import { test } from "@playwright/test";
import { defineGroupTests } from "./transactionsGroupSuite.ts";

test.use({ browserName: "webkit" });

defineGroupTests("webkit");
