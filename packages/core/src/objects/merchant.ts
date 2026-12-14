import type { ObjectDefinition } from "./define.ts";

export const merchantObject = {
  name: "merchant",
  table: null,
  key: "name",
  properties: {
    name: { column: "transactions.merchant", kind: "text", editable: false },
    logoUrl: { column: "transactions.logo_url", kind: "text", nullable: true, editable: false },
  },
} as const satisfies ObjectDefinition;
