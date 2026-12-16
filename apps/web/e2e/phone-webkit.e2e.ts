import { test } from "@playwright/test";
import { definePhoneTests } from "./phoneSuite.ts";

test.use({ browserName: "webkit" });

definePhoneTests("webkit");
