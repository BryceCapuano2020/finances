import { afterEach, describe, expect, it, vi } from "vitest";
import { boot } from "./boot.ts";

const FILES = { "/spending": ["/assets/Home.js", "/assets/Home.css"] };
const memory = (): Storage => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as Storage;
};

const page = (at: { pathname?: string; search?: string; hash?: string; online?: boolean }) => {
  const links: Record<string, string>[] = [];
  const win = {
    location: { pathname: "/", search: "", hash: "", ...at },
    navigator: { onLine: at.online ?? true },
    document: {
      createElement: () => ({}) as Record<string, string>,
      head: { append: (link: Record<string, string>) => void links.push(link) },
    },
    localStorage: memory(),
  } as unknown as Window;
  const fetch = vi.fn(
    (_path: string, _init: RequestInit) => new Promise<Response>(() => undefined),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("sessionStorage", memory());
  boot(win, FILES);
  return { win, links, asked: fetch.mock.calls.map(([path]) => path.split("?")[0]) };
};

const READS = [
  "/api/snapshot",
  "/api/insights",
  "/api/sync-status",
  "/api/net-worth",
  "/api/plaid/items",
];

describe("boot", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preloads the room's chunk and styles and starts the first reads", () => {
    const { links, asked } = page({});
    expect(links).toEqual([
      { rel: "modulepreload", crossOrigin: "", href: "/assets/Home.js" },
      { rel: "preload", as: "style", crossOrigin: "", href: "/assets/Home.css" },
    ]);
    expect(asked).toEqual(READS);
  });

  it.each([
    ["the demo", { search: "?demo" }],
    ["a connect page", { pathname: "/connect/abc" }],
    ["the OAuth return", { pathname: "/connect/oauth" }],
    ["a route it does not know", { hash: "#/merchant/abc" }],
  ])("does nothing on %s", (_name, at) => {
    const { links, asked, win } = page(at);
    expect(links).toEqual([]);
    expect(asked).toEqual([]);
    expect(win.ingotEarly).toBeUndefined();
  });

  it("preloads and reads nothing when the browser is offline", () => {
    const { links, asked } = page({ online: false });
    expect(links).toEqual([]);
    expect(asked).toEqual([]);
  });

  it.each(["#constructor", "#__proto__", "#toString"])("does nothing on %s", (hash) => {
    expect(page({ hash }).asked).toEqual([]);
  });
});
