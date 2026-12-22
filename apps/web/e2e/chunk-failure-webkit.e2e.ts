import { test } from "@playwright/test";
import { chunkFailureTests } from "./chunk-failure.ts";

test.use({ browserName: "webkit" });

chunkFailureTests();
