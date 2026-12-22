import { test } from "@playwright/test";
import { defineLeaveFlushTests } from "./leaveFlushSuite.ts";

test.use({ browserName: "webkit" });

defineLeaveFlushTests("webkit");
