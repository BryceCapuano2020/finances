import { test } from "@playwright/test";
import { defineAccountLayoutTests } from "./accountPageSuite.ts";

test.use({ browserName: "webkit", reducedMotion: "reduce" });

defineAccountLayoutTests("webkit");
