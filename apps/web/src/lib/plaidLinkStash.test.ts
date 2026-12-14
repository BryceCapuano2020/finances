import { describe, expect, it } from "vitest";
import { isOauthReturn, readLink, stashLink } from "./plaidLinkStash.ts";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe("link stash", () => {
  it("returns what was stashed, with the item for update mode", () => {
    const store = memory();
    stashLink(store, { token: "link-1", itemId: "item1" });
    expect(readLink(store)).toEqual({ token: "link-1", itemId: "item1" });
  });
  it("returns a new link without an item", () => {
    const store = memory();
    stashLink(store, { token: "link-2" });
    expect(readLink(store)).toEqual({ token: "link-2" });
  });
  it("is empty when nothing or junk is stored", () => {
    const store = memory();
    expect(readLink(store)).toBeNull();
    store.setItem("ingot-plaid-link", "{nope");
    expect(readLink(store)).toBeNull();
  });
});

describe("isOauthReturn", () => {
  it("matches only the redirect page", () => {
    expect(isOauthReturn("/connect/oauth")).toBe(true);
    expect(isOauthReturn("/connect/oauth/")).toBe(true);
    expect(isOauthReturn("/connect/req1")).toBe(false);
    expect(isOauthReturn("/")).toBe(false);
  });
});
