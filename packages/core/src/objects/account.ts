import type { ObjectDefinition } from "./define.ts";

export const MAX_ACCOUNT_NAME = 100;

export const accountObject = {
  name: "account",
  table: "accounts",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    source: {
      column: "source",
      kind: "enum",
      values: ["plaid", "monarch", "detected", "manual"],
      editable: false,
    },
    externalId: { column: "external_id", kind: "text", editable: false },
    name: { column: "name", kind: "text", editable: false },
    institution: { column: "institution", kind: "text", editable: false },
    type: {
      column: "type",
      kind: "enum",
      values: ["cash", "credit", "investment", "loan", "other"],
      editable: false,
    },
    subtype: { column: "subtype", kind: "text", editable: false },
    balanceCents: { column: "balance_cents", kind: "cents", editable: false },
    updatedAt: { column: "updated_at", kind: "timestamp", editable: false },
    closedOn: { column: "closed_on", kind: "date", nullable: true, editable: false },
    openedOn: { column: "opened_on", kind: "date", nullable: true, editable: false },
    mask: { column: "mask", kind: "text", nullable: true, editable: false },
    officialName: { column: "official_name", kind: "text", nullable: true, editable: false },
    bankLastReportedOn: {
      column: "bank_last_reported_on",
      kind: "date",
      nullable: true,
      editable: false,
    },
    userName: {
      column: "user_name",
      kind: "text",
      maxLength: MAX_ACCOUNT_NAME,
      nullable: true,
      editable: true,
    },
    hidden: { column: "hidden", kind: "boolean", editable: true },
  },
  internal: [
    "accounts.available_cents",
    "accounts.credit_limit_cents",
    "accounts.persistent_account_id",
    "accounts.balance_missing",
    "accounts.part_of",
    "accounts.part_cents",
    "accounts.part_on",
  ],
} as const satisfies ObjectDefinition;
