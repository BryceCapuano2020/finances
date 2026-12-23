import { HonoRequest } from "hono/request";
import { vi } from "vitest";
import type { Env } from "../../src/env.ts";
import { buildApp } from "../../src/index.ts";
import { testD1 } from "../d1.ts";

const ORIGIN = "https://app.test";
const SKIP = new Set(["then", "toJSON"]);

const recording = (value: unknown, path: string, seen: Set<string>): unknown => {
  if (Array.isArray(value)) return value.map((v) => recording(v, `${path}[]`, seen));
  if (typeof value !== "object" || value === null) return value;
  return new Proxy(value as Record<string, unknown>, {
    get(target, key) {
      if (typeof key !== "string" || SKIP.has(key) || key in Object.prototype)
        return Reflect.get(target, key);
      const at = path ? `${path}.${key}` : key;
      seen.add(at);
      return recording(target[key], at, seen);
    },
  });
};

export const probe = async (route: string, body: unknown = {}) => {
  const [method, path] = route.split(" ") as [string, string];
  const env = { DB: testD1(), APP_ORIGIN: ORIGIN, MONARCH_ENABLED: "true" } as unknown as Env;
  const app = buildApp(env, () => ({ verify: async () => true }));
  const fields = new Set<string>();
  const query = new Set<string>();
  const readQuery = HonoRequest.prototype.query;
  const readQueries = HonoRequest.prototype.queries;
  const readParam = URLSearchParams.prototype.getAll;
  const readOne = URLSearchParams.prototype.get;
  const spies = [
    vi
      .spyOn(HonoRequest.prototype, "json")
      .mockImplementation(async () => recording(structuredClone(body), "", fields) as never),
    vi.spyOn(HonoRequest.prototype, "query").mockImplementation(function (
      this: HonoRequest,
      key?: string,
    ) {
      if (key) query.add(key);
      return (readQuery as (k?: string) => never).call(this, key);
    }),
    vi.spyOn(HonoRequest.prototype, "queries").mockImplementation(function (
      this: HonoRequest,
      key?: string,
    ) {
      if (key) query.add(key);
      return (readQueries as (k?: string) => never).call(this, key);
    }),
    vi.spyOn(URLSearchParams.prototype, "getAll").mockImplementation(function (
      this: URLSearchParams,
      key: string,
    ) {
      query.add(key);
      return readParam.call(this, key);
    }),
    vi.spyOn(URLSearchParams.prototype, "get").mockImplementation(function (
      this: URLSearchParams,
      key: string,
    ) {
      query.add(key);
      return readOne.call(this, key);
    }),
  ];
  const url = `${path.replace(":month", "2030-01").replace(/:\w+/g, "x1")}?from=2030-01-01&to=2030-01-31`;
  const response = await app.request(
    url,
    {
      method,
      headers: {
        origin: ORIGIN,
        "cf-access-jwt-assertion": "t",
        "content-type": "application/json",
      },
      ...(method === "GET" ? {} : { body: "{}" }),
    },
    env,
  );
  for (const spy of spies) spy.mockRestore();
  return { status: response.status, fields: [...fields].sort(), query: [...query].sort() };
};

export const served = () => [
  ...new Set(
    buildApp({ MONARCH_ENABLED: "true" } as Env)
      .routes.filter((r) => r.method !== "ALL")
      .map((r) => `${r.method} ${r.path}`),
  ),
];
