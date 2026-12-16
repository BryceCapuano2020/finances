import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const stubDocument = (status: "loading" | "loaded") => {
  const measureText = vi.fn((text: string) => ({ width: text.length * 5 }));
  vi.stubGlobal("document", {
    body: {},
    fonts: { status, ready: Promise.resolve() },
    createElement: () => ({ getContext: () => ({ font: "", measureText }) }),
  });
  vi.stubGlobal("getComputedStyle", () => ({ fontFamily: "Test" }));
  return measureText;
};

const load = async () => {
  vi.resetModules();
  return import("./textWidth.ts");
};

const Probe = ({ read }: { read: () => boolean }) => createElement("i", null, String(read()));

afterEach(() => vi.unstubAllGlobals());

describe("measureWith", () => {
  it("measures each font and text once once fonts are loaded", async () => {
    const measureText = stubDocument("loaded");
    const { measureWith } = await load();
    const measure = measureWith(11, 400);
    expect(measure("Paychecks")).toBe(45);
    expect(measure("Paychecks")).toBe(45);
    expect(measureText).toHaveBeenCalledTimes(1);
    measureWith(11, 600)("Paychecks");
    expect(measureText).toHaveBeenCalledTimes(2);
  });

  it("does not keep widths measured before the fonts load", async () => {
    const measureText = stubDocument("loading");
    const { measureWith } = await load();
    const measure = measureWith(11, 400);
    measure("Paychecks");
    measure("Paychecks");
    expect(measureText).toHaveBeenCalledTimes(2);
  });

  it("estimates the width where there is no document", async () => {
    vi.stubGlobal("document", undefined);
    const { measureWith } = await load();
    expect(measureWith(10, 400)("abcd")).toBeCloseTo(22);
  });
});

describe("useFontsReady", () => {
  const html = async () => {
    const { useFontsReady } = await load();
    return renderToString(createElement(Probe, { read: useFontsReady }));
  };

  it("starts false while fonts load and true once loaded", async () => {
    stubDocument("loading");
    expect(await html()).toContain("false");
    stubDocument("loaded");
    expect(await html()).toContain("true");
  });
});
