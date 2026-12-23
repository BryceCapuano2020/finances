import { test } from "@playwright/test";
import { defineBankPickerTests } from "./bankPickerSuite.ts";

test.use({ browserName: "webkit" });

defineBankPickerTests();
