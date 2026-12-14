import { demoSnapshot, describePreferences, withDefaults } from "@finances/core";
import { expect, it } from "vitest";
import { call } from "../../../../test/mcp-read.ts";
import { getReference } from "./reference.ts";
import { validateOutput } from "./testing.ts";

it("returns every section with ids by default", async () => {
  const { data } = await call(getReference, {});
  const snapshot = demoSnapshot();
  expect((data.categories as { id: string }[]).map((c) => c.id)).toEqual(
    snapshot.categories.map((c) => c.id),
  );
  expect(data.tags).toEqual([
    { id: "trip", name: "trip" },
    { id: "work", name: "work" },
  ]);
  expect((data.rules as { id: string; position: number }[]).slice(0, 2)).toMatchObject([
    { id: "rule1", position: 0 },
    { id: "rule1b", position: 1 },
  ]);
  expect((data.goals as { id: string }[]).map((g) => g.id)).toContain("g1");
  expect(data.saved_filters).toEqual([{ id: "sf1", name: "Big", query: { minCents: 10000 } }]);
  expect(validateOutput(getReference, data)).toBeNull();
});

it("includes the preferences from the registry, with allowed values", async () => {
  const { data } = await call(getReference, { sections: ["preferences"] });
  expect(Object.keys(data)).toEqual(["currency", "preferences"]);
  const prefs = data.preferences as {
    key: string;
    value: unknown;
    type: string;
    values?: string[];
  }[];
  expect(prefs.map((p) => p.key)).toEqual(describePreferences(withDefaults({})).map((p) => p.key));
  expect(prefs.find((p) => p.key === "compareTo")).toMatchObject({
    value: "usual",
    type: "enum",
    values: ["usual", "previous", "lastYear"],
  });
  expect(validateOutput(getReference, data)).toBeNull();
});

it("returns only the sections asked for", async () => {
  const { data } = await call(getReference, { sections: ["tags"] });
  expect(Object.keys(data)).toEqual(["currency", "tags"]);
});

it("adds raw category fields when detailed", async () => {
  const { data } = await call(getReference, {
    sections: ["categories"],
    response_format: "detailed",
  });
  expect((data.categories as object[])[1]).toHaveProperty("variability", "fixed");
  expect(validateOutput(getReference, data)).toBeNull();
});
