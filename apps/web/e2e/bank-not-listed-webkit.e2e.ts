import { test } from "@playwright/test";
import { defineBankNotListedTests } from "./bankNotListedSuite.ts";

test.use({ browserName: "webkit" });

defineBankNotListedTests();
