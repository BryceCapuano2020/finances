import { test } from "@playwright/test";
import { refusalToastSuite } from "./refusalToastSuite.ts";

test.use({ browserName: "webkit" });

refusalToastSuite();
