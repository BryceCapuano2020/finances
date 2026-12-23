import { test } from "@playwright/test";
import {
  defineRefreshLayoutTests,
  defineRefreshRaceTests,
  defineRefreshScrollTests,
} from "./refreshSuite.ts";

test.use({ browserName: "webkit" });

defineRefreshLayoutTests();
defineRefreshScrollTests();
defineRefreshRaceTests();
