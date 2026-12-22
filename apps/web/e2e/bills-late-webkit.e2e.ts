import { test } from "@playwright/test";
import { lateBills } from "./bills-late.ts";

test.use({ browserName: "webkit" });

lateBills();
