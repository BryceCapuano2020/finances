import { afterEach, describe, expect, it, vi } from "vitest";

const memoryStorage = (): Storage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
};

describe("startFirstLoad", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requests the data at once, before any component renders", async () => {
    const fetch = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", {
      location: { search: "", pathname: "/", href: "http://x/", hash: "" },
      addEventListener: vi.fn(),
      history: { replaceState: vi.fn() },
    });
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    const { startFirstLoad } = await import("./data.tsx");
    startFirstLoad();
    expect(fetch).toHaveBeenCalled();
    const calls = fetch.mock.calls.length;
    startFirstLoad();
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("asks for the first page of rows too when the page opens on Transactions", async () => {
    vi.resetModules();
    const fetch = vi.fn((_path: string) => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetch);
    const hash = "#/spending/transactions";
    vi.stubGlobal("window", {
      location: { search: "", pathname: "/", href: `http://x/${hash}`, hash },
      addEventListener: vi.fn(),
      history: { replaceState: vi.fn() },
    });
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    const { startFirstLoad } = await import("./data.tsx");
    startFirstLoad();
    expect(fetch.mock.calls.map(([path]) => path)).toContainEqual(
      expect.stringMatching(/^\/api\/transactions\?.*limit=500/),
    );
  });

  it("drops the early rows when the first load fails, so a retry asks again", async () => {
    vi.resetModules();
    const fetch = vi.fn((path: string) =>
      path.startsWith("/api/snapshot")
        ? Promise.reject(new TypeError("down"))
        : Promise.resolve(Response.json([])),
    );
    vi.stubGlobal("fetch", fetch);
    const hash = "#/spending/transactions";
    vi.stubGlobal("window", {
      location: { search: "", pathname: "/", href: `http://x/${hash}`, hash },
      addEventListener: vi.fn(),
      history: { replaceState: vi.fn() },
    });
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    const { startFirstLoad } = await import("./data.tsx");
    const { takeFirstTransactions } = await import("./lib/firstTransactions.ts");
    startFirstLoad();
    const asked = fetch.mock.calls.map(([path]) => path).find((p) => p.includes("limit=500"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(takeFirstTransactions(asked ?? "")).toBeNull();
  });
});
