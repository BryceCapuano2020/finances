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
});
