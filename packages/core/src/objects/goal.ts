import type { ObjectDefinition } from "./define.ts";

export const goalObject = {
  name: "goal",
  table: "goals",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    source: { column: "source", kind: "text", editable: false },
    name: { column: "name", kind: "text", maxLength: 100, editable: true },
    targetCents: { column: "target_cents", kind: "cents", min: 0, editable: true },
    currentCents: { column: "current_cents", kind: "cents", min: 0, editable: true },
    monthlyPlannedCents: { column: "monthly_planned_cents", kind: "cents", min: 0, editable: true },
    accountIds: { column: "account_ids_json", kind: "refs", relation: "account", editable: true },
    targetMonth: { column: "target_month", kind: "month", nullable: true, editable: true },
  },
} as const satisfies ObjectDefinition;
