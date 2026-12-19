import { afterEach, describe, expect, it, vi } from "vitest";
import { modKeyLabel } from "./platform.ts";

const on = (platform: string) => vi.stubGlobal("navigator", { platform });

describe("modKeyLabel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(["MacIntel", "iPhone", "iPad"])("uses the command sign on %s", (platform) => {
    on(platform);
    expect(modKeyLabel()).toBe("⌘");
  });
  it.each(["Win32", "Linux x86_64"])("uses Ctrl+ on %s", (platform) => {
    on(platform);
    expect(modKeyLabel()).toBe("Ctrl+");
  });
  it("falls back to Ctrl+ when there is no navigator", () => {
    vi.stubGlobal("navigator", undefined);
    expect(modKeyLabel()).toBe("Ctrl+");
  });
});
