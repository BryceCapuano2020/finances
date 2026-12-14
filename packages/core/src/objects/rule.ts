import type { ObjectDefinition } from "./define.ts";

export const ruleObject = {
  name: "rule",
  table: "rules",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    source: { column: "source", kind: "text", editable: false },
    criteria: { column: "criteria_json", kind: "json", editable: true },
    actions: { column: "actions_json", kind: "json", editable: true },
    position: { column: "position", kind: "integer", min: 0, editable: true },
  },
} as const satisfies ObjectDefinition;
