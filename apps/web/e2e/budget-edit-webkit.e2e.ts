import { test } from "@playwright/test";
import { budgetEditing } from "./budget-edit.ts";

test.use({ browserName: "webkit" });

budgetEditing();
