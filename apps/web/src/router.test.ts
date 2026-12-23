import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as hashRoute from "./lib/hashRoute.ts";
// A cold import of the router and all of core is slow on a loaded machine. Importing here does it
// while the file is collected, which has no timeout.
import "./router.ts";

const fakeWindow = (start = "#/spending/transactions") => {
  const writes: { kind: string; url: string; state: unknown }[] = [];
  const entries: { url: string; state: unknown }[] = [{ url: start, state: null }];
  let at = 0;
  const location = {
    get hash() {
      return entries[at]?.url ?? "";
    },
  };
  const history = {
    get state() {
      return entries[at]?.state ?? null;
    },
    replaceState(state: unknown, _: string, url?: string) {
      writes.push({ kind: "replace", url: url ?? location.hash, state });
      entries[at] = { url: url || location.hash, state };
    },
    pushState(state: unknown, _: string, url: string) {
      writes.push({ kind: "push", url, state });
      entries.splice(at + 1, entries.length, { url, state });
      at += 1;
    },
    back() {
      at = Math.max(0, at - 1);
    },
  };
  const handlers = new Map<string, () => void>();
  const addEventListener = (type: string, fn: () => void) => handlers.set(type, fn);
  const doc = { visibilityState: "visible", addEventListener };
  return {
    window: { location, history, dispatchEvent: () => true, addEventListener },
    document: doc,
    handlers,
    writes,
  };
};

const load = async (start?: string) => {
  const fake = fakeWindow(start);
  vi.stubGlobal("window", fake.window);
  vi.stubGlobal("document", fake.document);
  vi.resetModules();
  // The router only imports React for its hooks. Stubbing it keeps every fresh load() from
  // re-evaluating React, which is the slow part of a load on a busy machine. doMock, not
  // vi.mock: with `--isolate=false` a hoisted mock would leak into later files, and a screen
  // test would get this stub's `{}` back from useLocation.
  vi.doMock("react", () => ({
    useEffect: () => {},
    useRef: () => ({}),
    useSyncExternalStore: () => ({}),
  }));
  // hashRoute keeps no state. Handing every fresh router the same one stops each load() from
  // re-evaluating all of core.
  vi.doMock("./lib/hashRoute.ts", () => hashRoute);
  const router = await import("./router.ts");
  return { ...router, writes: fake.writes, win: fake.window, fake };
};

const tx = (id: string) => new URLSearchParams({ tx: id });

afterAll(() => {
  vi.doUnmock("react");
  vi.doUnmock("./lib/hashRoute.ts");
  vi.resetModules();
});

describe("setParams", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("writes a lone replace at once", async () => {
    const { setParams, writes, readLocation } = await load();
    setParams(tx("t1"), "replace");
    expect(writes).toEqual([
      { kind: "replace", url: "#/spending/transactions?tx=t1", state: null },
    ]);
    expect(readLocation().params.get("tx")).toBe("t1");
  });

  it("keeps a burst of replaces to about five writes a second and reads the latest at once", async () => {
    const { setParams, writes, readLocation } = await load();
    for (let i = 0; i < 300; i++) {
      setParams(tx(`t${i}`), "replace", { txOpen: true });
      expect(readLocation().params.get("tx")).toBe(`t${i}`);
      vi.advanceTimersByTime(30);
    }
    vi.runAllTimers();
    expect(writes.length).toBeLessThanOrEqual(Math.ceil((300 * 30) / 200) + 1);
    expect(writes.at(-1)).toEqual({
      kind: "replace",
      url: "#/spending/transactions?tx=t299",
      state: { txOpen: true },
    });
  });

  it("writes a pending replace before a push so the push lands after it", async () => {
    const { setParams, writes } = await load();
    setParams(tx("t1"), "replace");
    setParams(tx("t2"), "replace");
    setParams(tx("t3"), "push");
    expect(writes.map((w) => `${w.kind} ${w.url}`)).toEqual([
      "replace #/spending/transactions?tx=t1",
      "replace #/spending/transactions?tx=t2",
      "push #/spending/transactions?tx=t3",
    ]);
  });

  it("writes a pending replace before going back", async () => {
    const { setParams, back, writes, win } = await load();
    setParams(tx("t1"), "push", { txOpen: true });
    setParams(tx("t2"), "replace", { txOpen: true });
    setParams(tx("t3"), "replace", { txOpen: true });
    back();
    expect(writes.at(-1)?.url).toBe("#/spending/transactions?tx=t3");
    expect(win.location.hash).toBe("#/spending/transactions");
  });

  it("drops a pending replace once the page has moved to another entry", async () => {
    const { setParams, writes, win, readLocation } = await load();
    setParams(tx("t1"), "replace");
    setParams(tx("t2"), "replace");
    win.history.pushState(null, "", "#/wealth");
    vi.runAllTimers();
    expect(win.location.hash).toBe("#/wealth");
    expect(writes.map((w) => w.url)).not.toContain("#/spending/transactions?tx=t2");
    expect(readLocation().path).toBe("/wealth");
  });

  it("writes a pending replace on pagehide", async () => {
    const { setParams, win, fake } = await load();
    setParams(tx("t1"), "replace");
    setParams(tx("t2"), "replace");
    expect(win.location.hash).toBe("#/spending/transactions?tx=t1");
    fake.handlers.get("pagehide")?.();
    expect(win.location.hash).toBe("#/spending/transactions?tx=t2");
  });

  it("writes a pending replace when the page turns hidden", async () => {
    const { setParams, win, fake } = await load();
    setParams(tx("t1"), "replace");
    setParams(tx("t2"), "replace");
    fake.document.visibilityState = "visible";
    fake.handlers.get("visibilitychange")?.();
    expect(win.location.hash).toBe("#/spending/transactions?tx=t1");
    fake.document.visibilityState = "hidden";
    fake.handlers.get("visibilitychange")?.();
    expect(win.location.hash).toBe("#/spending/transactions?tx=t2");
  });

  it("applies a deferred replace that a reload left behind", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    const reloaded = await load("#/spending/transactions?tx=t1");
    expect(reloaded.win.location.hash).toBe("#/spending/transactions?tx=t2");
    const later = await load("#/spending/transactions?tx=t1");
    expect(later.win.location.hash).toBe("#/spending/transactions?tx=t1");
  });

  it("applies a left-behind replace however long the reload takes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    const reloaded = await load("#/spending/transactions?tx=t1");
    expect(reloaded.win.location.hash).toBe("#/spending/transactions?tx=t2");
  });

  it("forgets a left-behind replace once a later write has happened", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    vi.advanceTimersByTime(300);
    expect(first.win.location.hash).toBe("#/spending/transactions?tx=t2");
    first.setParams(tx("t1"), "replace");
    vi.advanceTimersByTime(300);
    expect(first.win.location.hash).toBe("#/spending/transactions?tx=t1");
    const reopened = await load("#/spending/transactions?tx=t1");
    expect(reopened.win.location.hash).toBe("#/spending/transactions?tx=t1");
  });

  it("keeps a replace for a reload that started before the timer wrote it", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    vi.advanceTimersByTime(300);
    const reloaded = await load("#/spending/transactions?tx=t1");
    expect(reloaded.win.location.hash).toBe("#/spending/transactions?tx=t2");
  });

  it("forgets a left-behind replace when the address changes by a link or back", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    vi.advanceTimersByTime(300);
    first.fake.handlers.get("hashchange")?.();
    const reopened = await load("#/spending/transactions?tx=t1");
    expect(reopened.win.location.hash).toBe("#/spending/transactions?tx=t1");
  });

  it("keeps a replace for a reload that started before the timer wrote it", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const first = await load();
    first.setParams(tx("t1"), "replace");
    first.setParams(tx("t2"), "replace");
    vi.advanceTimersByTime(300);
    const reloaded = await load("#/spending/transactions?tx=t1");
    expect(reloaded.win.location.hash).toBe("#/spending/transactions?tx=t2");
  });
});
