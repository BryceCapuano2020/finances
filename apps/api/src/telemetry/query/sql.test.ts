import { SINGLE_TENANT } from "@finances/core";
import { expect, it } from "vitest";
import { performanceSql } from "./sql.ts";

it("builds the slowest actions query", () => {
  expect(performanceSql("actions", SINGLE_TENANT, 7)).toMatchInlineSnapshot(`
    "SELECT blob3 AS name, quantileWeighted(0.5, double1, _sample_interval) AS p50, quantileWeighted(0.95, double1, _sample_interval) AS p95, SUM(_sample_interval) AS count
    FROM finances_metrics
    WHERE index1 = 'owner' AND blob1 = '1'
    AND blob2 = 'action'
    AND timestamp > NOW() - INTERVAL '7' DAY
    GROUP BY name
    ORDER BY p95 DESC
    LIMIT 25"
  `);
});

it("builds the slowest routes query", () => {
  expect(performanceSql("routes", SINGLE_TENANT, 1)).toMatchInlineSnapshot(`
    "SELECT blob3 AS name, quantileWeighted(0.5, double1, _sample_interval) AS p50, quantileWeighted(0.95, double1, _sample_interval) AS p95, SUM(_sample_interval) AS count, SUM(double4 * _sample_interval) / SUM(_sample_interval) AS avg_rows_read, SUM(double2 * _sample_interval) / SUM(_sample_interval) AS avg_queries
    FROM finances_metrics
    WHERE index1 = 'owner' AND blob1 = '1'
    AND blob2 = 'request'
    AND timestamp > NOW() - INTERVAL '1' DAY
    GROUP BY name
    ORDER BY p95 DESC
    LIMIT 25"
  `);
});

it("clamps the window to whole days between 1 and 30", () => {
  expect(performanceSql("actions", SINGLE_TENANT, 99)).toContain("INTERVAL '30' DAY");
  expect(performanceSql("actions", SINGLE_TENANT, Number.NaN)).toContain("INTERVAL '1' DAY");
  expect(performanceSql("actions", SINGLE_TENANT, 2.9)).toContain("INTERVAL '2' DAY");
});
