import { test } from "@playwright/test";
import { defineReviewSwipeTests } from "./reviewSwipeSuite.ts";

test.use({ browserName: "webkit" });

defineReviewSwipeTests();
