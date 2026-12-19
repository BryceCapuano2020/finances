import { test } from "@playwright/test";
import { definePanels320Tests } from "./panels320Suite.ts";

test.use({ browserName: "webkit" });

definePanels320Tests();
