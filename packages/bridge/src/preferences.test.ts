import { beforeEach, describe, expect, test } from "vitest";
import { household } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (input: object) => json(session.edit("preferences", JSON.stringify(input)));
const chosen = () => {
  const view = json(session.view("overview", "{}"));
  const pick = (list: { value: string; selected: boolean }[]) =>
    list.find((o) => o.selected)?.value;
  return [pick(view.customize.charts), pick(view.customize.compare)];
};

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(household({})), TODAY);
});

describe("preferences", () => {
  test("shows the chart choice at once and sends what web sends", () => {
    const made = edit({ set: { spendingChart: "difference" } });
    expect(made.requests).toEqual([
      { method: "PATCH", path: "api/preferences", body: '{"spendingChart":"difference"}' },
    ]);
    expect(made.label).toBeNull();
    expect(chosen()).toEqual(["difference", "usual"]);
    session.confirm(made.token, []);
    expect(json(session.text()).preferences.spendingChart).toBe("difference");
  });

  test("goes back when the save fails", () => {
    const made = edit({ set: { spendingChart: "difference" } });
    session.revert(made.token);
    expect(chosen()).toEqual(["flexible", "usual"]);
  });
});
