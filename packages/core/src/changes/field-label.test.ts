import { describe, expect, it } from "vitest";
import { fieldLabel } from "./field-label.ts";

describe("fieldLabel", () => {
  it.each([
    ["target_cents", "Target"],
    ["criteria_json", "Match"],
    ["sinking_funds_json", "Sinking funds"],
    ["category_id", "Category"],
    ["count_as_spending", "Counts as spending"],
    ["reviewed", "Reviewed"],
  ])("%s reads %s", (field, label) => expect(fieldLabel(field)).toBe(label));
});
