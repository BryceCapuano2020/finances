import { beforeEach, describe, expect, test } from "vitest";
import { household } from "./household.ts";
import * as session from "./session.ts";

const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const on = () => json(session.view("display", "{}")).rows[0].on;

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(household()), "2030-01-15");
});

describe("display", () => {
  test("saves the preference as web does, offers Undo and takes it back", () => {
    const made = edit("display", { key: "showCents", on: true });
    expect(made.label).toBe("Show cents on");
    expect(made.requests).toEqual([
      { method: "PATCH", path: "api/preferences", body: '{"showCents":true}' },
    ]);
    expect(on()).toBe(true);
    edit("undo", { token: made.token });
    expect(on()).toBe(false);
  });

  test("refuses a preference the page does not have", () => {
    expect(edit("display", { key: "nope", on: true }).error).toBeTruthy();
  });
});
