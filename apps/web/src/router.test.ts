import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakeWindow = () => {
  const writes: { kind: string; url: string; state: unknown }[] = [];
  const entries: { url: string; state: unknown }[] = [
    { url: "#/spending/transactions", state: null },
  ];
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
  return { window: { location, history, dispatchEvent: () => true }, writes };
};

const load = async () => {
  const fake = fakeWindow();
  vi.stubGlobal("window", fake.window);
  vi.resetModules();
  const router = await import("./router.ts");
  return { ...router, writes: fake.writes, win: fake.window };
};

const tx = (id: string) => new URLSearchParams({ tx: id });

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
});
