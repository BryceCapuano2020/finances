import { addMonths, DEMO_TODAY, demoSnapshot, monthOf, windowed } from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import * as session from "./session.ts";

const full = demoSnapshot();
const month = monthOf(DEMO_TODAY);
const loaded = windowed(full, `${addMonths(month, -3)}-01`);
const params = JSON.stringify({ p: `month:${addMonths(month, -2)}-01` });
const overview = () => JSON.parse(session.view("overview", params));
const usual = () => overview().chart.reference.length > 0;

describe("the longer snapshot behind the usual line", () => {
  beforeEach(() => {
    session.close();
    session.open(JSON.stringify(loaded), DEMO_TODAY);
  });

  test("is asked for, then draws the usual line", () => {
    expect(overview().longer).toEqual({ from: expect.stringMatching(/-01$/) });
    expect(usual()).toBe(false);
    session.putLonger(JSON.stringify(full));
    expect(usual()).toBe(true);
    expect(overview().chart.note).toBeNull();
  });

  test("says when it could not be read", () => {
    session.putLonger("");
    expect(overview().chart.note).toBe("Could not load the average");
  });

  test("is dropped by any change to the rows", () => {
    session.putLonger(JSON.stringify(full));
    const id = loaded.transactions[0]?.id as string;
    session.edit("patch", JSON.stringify({ ids: [id], set: { notes: "changed" } }));
    expect(usual()).toBe(false);
  });
});
