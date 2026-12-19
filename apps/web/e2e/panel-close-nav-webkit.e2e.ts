import { test } from "@playwright/test";
import { definePanelCloseNavTests } from "./panelCloseNavSuite.ts";

test.use({ browserName: "webkit" });

definePanelCloseNavTests();
