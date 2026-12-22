import { test } from "@playwright/test";
import { definePanelDeleteTests } from "./panelDeleteSuite.ts";

test.use({ browserName: "webkit" });

definePanelDeleteTests();
