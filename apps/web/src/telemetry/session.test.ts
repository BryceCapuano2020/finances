import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "ingot-session";

const memoryStore = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

// A new page load: the module remembers its id, so each one imports it again.
const load = async (storage: unknown) => {
  vi.resetModules();
  vi.stubGlobal("sessionStorage", storage);
  return (await import("./session.ts")).sessionId;
};

describe("sessionId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates one id and reuses it", async () => {
    const store = memoryStore();
    const id = (await load(store))();
    expect(id).not.toBe("");
    expect(store.getItem(KEY)).toBe(id);
    expect((await load(store))()).toBe(id);
  });

  it("still returns an id when storage throws or is missing", async () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    for (const storage of [broken, undefined]) {
      const sessionId = await load(storage);
      const id = sessionId();
      expect(id).not.toBe("");
      expect(sessionId()).toBe(id);
    }
  });
});
