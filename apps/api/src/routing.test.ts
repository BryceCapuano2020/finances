import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import "../test/cloudflare-workers.ts";
import type { Env } from "./env.ts";
import { buildApp } from "./index.ts";
import { staticMiss, WORKER_PATHS } from "./static-miss.ts";

const workerFirst: string[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "wrangler.jsonc"), "utf8"),
).assets.run_worker_first;

const AWAITING_OWNER: string[] = [];

// A path the Worker keeps for itself is never answered from the static files.
const assets = { fetch: async () => new Response("index") } as unknown as Fetcher;
const isWorkerPath = (path: string) =>
  staticMiss(new Request(`https://api.example.test${path}`), assets) === null;

it("sends every API route to the Worker before static assets", () => {
  const paths = buildApp({} as Env)
    .routes.map((r) => r.path)
    .filter((p) => p !== "/*");
  expect(
    paths.filter((p) => !isWorkerPath(p)),
    "Add the path to run_worker_first in wrangler.jsonc, then remove it from AWAITING_OWNER",
  ).toEqual(AWAITING_OWNER);
});

it("keeps the Worker's own paths the same as the ones wrangler sends it first", () => {
  expect(WORKER_PATHS).toEqual(workerFirst);
});
