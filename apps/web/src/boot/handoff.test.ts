import { afterEach, describe, expect, it, vi } from "vitest";
import { boot } from "./boot.ts";

const memory = (): Storage => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  } as Storage;
};

const open = async (
  hash: string,
  answer: (path: string, init?: RequestInit) => Promise<Response>,
) => {
  vi.resetModules();
  const fetch = vi.fn(answer);
  const win = {
    location: { search: "", pathname: "/", href: `http://x/${hash}`, hash },
    navigator: { onLine: true },
    document: { createElement: () => ({}), head: { append: () => undefined } },
    addEventListener: vi.fn(),
    history: { replaceState: vi.fn() },
    localStorage: memory(),
  };
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", win.localStorage);
  vi.stubGlobal("sessionStorage", memory());
  boot(win as unknown as Window, { "/spending": [], "/spending/transactions": [] });
  const api = await import("../api.ts");
  return { fetch, api, asked: () => fetch.mock.calls.map(([path]) => path) };
};

const never = (_path: string, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    const abort = () => reject(new DOMException("aborted", "AbortError"));
    if (init?.signal?.aborted) abort();
    init?.signal?.addEventListener("abort", abort);
  });
const ok = () => Promise.resolve(Response.json({ ok: true }));

describe("early reads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each(["", "#/spending/transactions"])("asks once for each first read on %s", async (hash) => {
    // These reads never answer. On a real clock they would time out during a later test file and
    // ask again through that file's fetch.
    vi.useFakeTimers();
    const { asked } = await open(hash, never);
    const early = asked().length;
    const { startFirstLoad } = await import("../data.tsx");
    startFirstLoad();
    expect(asked()).toHaveLength(early);
    expect(new Set(asked()).size).toBe(early);
  });

  it("serves an early read once", async () => {
    const { api, asked } = await open("", ok);
    await api.getJson("/api/insights");
    const before = asked().length;
    await api.getJson("/api/insights");
    expect(asked()).toHaveLength(before + 1);
  });

  it("serves no early read after a write", async () => {
    const { api, asked } = await open("", ok);
    await api.postJson("/api/x");
    const before = asked().length;
    await api.getJson("/api/insights");
    expect(asked()).toHaveLength(before + 1);
  });

  it("serves no early read that has waited a minute", async () => {
    vi.useFakeTimers();
    const { api, asked } = await open("", ok);
    vi.advanceTimersByTime(61_000);
    const before = asked().length;
    await api.getJson("/api/insights");
    expect(asked()).toHaveLength(before + 1);
  });

  it("asks again when the early read failed", async () => {
    let calls = 0;
    const { api } = await open("", () =>
      ++calls <= 5 ? Promise.reject(new TypeError("down")) : ok(),
    );
    await expect(api.getJson("/api/insights")).resolves.toEqual({ ok: true });
  });

  it("passes a refused read on as the app's own would", async () => {
    const { api } = await open("", () => Promise.resolve(Response.json({}, { status: 401 })));
    await expect(api.getJson("/api/insights")).rejects.toMatchObject({ status: 401 });
  });

  it("gives up on a slow early read after the usual time", async () => {
    vi.useFakeTimers();
    const { api } = await open("", never);
    const read = expect(api.getJson("/api/insights")).rejects.toMatchObject({ status: 408 });
    await vi.advanceTimersByTimeAsync(20_000);
    await read;
  });
});
