import type { SavedFilter } from "@finances/core";
import { describe, expect, it } from "vitest";
import { mergeSavedFilters } from "./mergeSavedFilters.ts";

const f = (id: string): SavedFilter => ({ id, name: id, query: {} });

describe("mergeSavedFilters", () => {
  it("takes the server list when nothing changed meanwhile", () => {
    const asked = [f("a")];
    expect(mergeSavedFilters([f("a"), f("b")], asked, asked)).toEqual([f("a"), f("b")]);
  });

  it("keeps a filter saved while the request was out", () => {
    expect(mergeSavedFilters([f("a")], [], [f("new")])).toEqual([f("a"), f("new")]);
  });

  it("does not double a filter the server already has", () => {
    expect(mergeSavedFilters([f("a"), f("new")], [], [f("new")])).toEqual([f("a"), f("new")]);
  });

  it("keeps a filter deleted while the request was out deleted", () => {
    expect(mergeSavedFilters([f("a"), f("b")], [f("a"), f("b")], [f("b")])).toEqual([f("b")]);
  });
});
