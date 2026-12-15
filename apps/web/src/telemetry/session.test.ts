import { describe, expect, it } from "vitest";
import { SESSION_KEY, sessionIdIn } from "./session.ts";

const memoryStore = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe("sessionIdIn", () => {
  it("creates one id and reuses it", () => {
    const store = memoryStore();
    let n = 0;
    const next = () => `id-${++n}`;
    expect(sessionIdIn(store, next)).toBe("id-1");
    expect(sessionIdIn(store, next)).toBe("id-1");
    expect(store.getItem(SESSION_KEY)).toBe("id-1");
  });

  it("still returns an id when storage throws or is missing", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(sessionIdIn(broken, () => "a")).toBe("a");
    expect(sessionIdIn(null, () => "b")).toBe("b");
  });
});
