import { test } from "@playwright/test";
import { definePanelFocusTests } from "./panelFocusSuite.ts";

test.use({ browserName: "webkit" });

definePanelFocusTests();
