import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import "../test/cloudflare-workers.ts";
import type { Env } from "./env.ts";
import { buildApp } from "./index.ts";

const workerFirst: string[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "wrangler.jsonc"), "utf8"),
).assets.run_worker_first;

const covered = (path: string) =>
  workerFirst.some((rule) =>
    rule.endsWith("/*") ? path.startsWith(rule.slice(0, -1)) : path === rule,
  );

const AWAITING_OWNER = ["/oauth/authorize"];

it("sends every API route to the Worker before static assets", () => {
  const paths = buildApp({} as Env)
    .routes.map((r) => r.path)
    .filter((p) => p !== "/*");
  expect(
    paths.filter((p) => !covered(p)),
    "Add the path to run_worker_first in wrangler.jsonc, then remove it from AWAITING_OWNER",
  ).toEqual(AWAITING_OWNER);
});
