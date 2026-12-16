import { describe, expect, it } from "vitest";
import { tagOptions } from "./tagSuggestions.ts";

const tags = [
  { id: "a", name: "trip" },
  { id: "b", name: "tax" },
  { id: "c", name: "Tripod" },
];

describe("tagOptions", () => {
  it("lists tags containing the text, skipping tags on the row", () => {
    const names = tagOptions(tags, ["b"], "tr")
      .filter((o) => o.kind === "tag")
      .map((o) => o.name);
    expect(names).toEqual(["trip", "Tripod"]);
  });
  it("finds a near miss", () => {
    expect(tagOptions(tags, [], "tirp")[0]).toMatchObject({ kind: "tag", name: "trip" });
  });
  it("offers Create last when no tag matches the name exactly", () => {
    const options = tagOptions(tags, [], "tr");
    expect(options.at(-1)).toEqual({ kind: "create", name: "tr" });
  });
  it("is only Create when nothing else matches", () => {
    expect(tagOptions(tags, [], "brandnew")).toEqual([{ kind: "create", name: "brandnew" }]);
  });
  it("matches another case and offers no Create", () => {
    const options = tagOptions(tags, [], "TRIP");
    expect(options.map((o) => o.kind)).toEqual(["tag", "tag"]);
    expect(options[0]).toMatchObject({ name: "trip" });
  });
  it("offers nothing for a name already on the row", () => {
    expect(tagOptions(tags, ["a"], "trip").map((o) => o.name)).toEqual(["Tripod"]);
  });
  it("normalizes the typed name", () => {
    expect(tagOptions(tags, [], " #hash")).toEqual([{ kind: "create", name: "hash" }]);
  });
  it("caps tags at 6", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, name: `tag${i}` }));
    expect(tagOptions(many, [], "tag")).toHaveLength(7);
  });
  it("is empty for empty text", () => {
    expect(tagOptions(tags, [], "  ")).toEqual([]);
  });
});
