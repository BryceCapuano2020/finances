import { beforeEach, describe, expect, test } from "vitest";
import { household } from "./household.ts";
import * as session from "./session.ts";

const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const view = (name: string) => json(session.view(name, "{}"));
const on = (key: string) =>
  view("display")
    .sections.flatMap((s: { rows: { key: string; on: boolean }[] }) => s.rows)
    .find((r: { key: string }) => r.key === key).on;

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(household()), "2030-01-15");
});

const patch = (body: string) => [{ method: "PATCH", path: "api/preferences", body }];

describe("display", () => {
  test.each([
    ["showCents", "Show cents on", '{"showCents":true}'],
    ["gapShading", "Gap shading on", '{"gapShading":true}'],
    ["merchantSpark", "Merchant trend on", '{"merchantSpark":true}'],
    ["categoryIcons", "Category icons on", '{"categoryIcons":true}'],
    ["compareTo", "Compare with last year on", '{"compareTo":"lastYear"}'],
  ])("saves %s as web does, offers Undo and takes it back", (key, label, body) => {
    const made = edit("display", { key, on: true });
    expect(made.label).toBe(label);
    expect(made.requests).toEqual(patch(body));
    expect(on(key)).toBe(true);
    edit("undo", { token: made.token });
    expect(on(key)).toBe(false);
  });

  test("turning compare off saves usual and Undo restores the earlier choice", () => {
    session.close();
    session.open(
      JSON.stringify({ ...household(), preferences: { compareTo: "previous" } }),
      "2030-01-15",
    );
    const made = edit("display", { key: "compareTo", on: false });
    expect(made.requests).toEqual(patch('{"compareTo":"usual"}'));
    expect(edit("undo", { token: made.token }).requests).toEqual(patch('{"compareTo":"previous"}'));
  });

  test("changes the accent color and takes it back", () => {
    const gold = view("accent");
    const made = edit("display", { key: "accent", value: "blue" });
    expect(made.label).toBe("Accent saved");
    expect(made.requests).toEqual(patch('{"accent":"blue"}'));
    expect(view("accent")).not.toEqual(gold);
    edit("undo", { token: made.token });
    expect(view("accent")).toEqual(gold);
  });

  test("refuses a preference or a color the page does not have", () => {
    expect(edit("display", { key: "nope", on: true }).error).toBeTruthy();
    expect(edit("display", { key: "planCompare", on: true }).error).toBeTruthy();
    expect(edit("display", { key: "accent", value: "green" }).error).toBeTruthy();
  });
});
