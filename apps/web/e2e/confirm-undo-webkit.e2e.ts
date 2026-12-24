import { test } from "@playwright/test";
import { defineConfirmUndoTests } from "./confirmUndoSuite.ts";

test.use({ browserName: "webkit" });

defineConfirmUndoTests();
