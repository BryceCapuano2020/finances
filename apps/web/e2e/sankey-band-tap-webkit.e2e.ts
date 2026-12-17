import { test } from "@playwright/test";
import { defineSankeyBandTests } from "./sankeyBandSuite.ts";

test.use({ browserName: "webkit" });

defineSankeyBandTests("webkit");
