import { DETAIL_FIELDS } from "../sync/fields.ts";
import type { ObjectDefinition } from "./define.ts";

export const MAX_NOTES = 2_000;

export const transactionObject = {
  name: "transaction",
  table: "transactions",
  key: "id",
  properties: {
    id: { column: "id", kind: "id", editable: false },
    accountId: { column: "account_id", kind: "ref", relation: "account", editable: false },
    syncedDate: { column: "date", kind: "date", editable: false },
    date: { column: "transaction_overrides.date", kind: "date", editable: true },
    amountCents: { column: "amount_cents", kind: "cents", editable: false },
    syncedMerchant: { column: "merchant", kind: "text", editable: false },
    merchant: {
      column: "transaction_overrides.merchant",
      kind: "ref",
      relation: "merchant",
      editable: true,
    },
    rawDescription: { column: "raw_description", kind: "text", editable: false },
    syncedCategoryId: {
      column: "category_id",
      kind: "ref",
      relation: "category",
      nullable: true,
      editable: false,
    },
    providerCategory: {
      column: "provider_category",
      kind: "text",
      nullable: true,
      editable: false,
    },
    categoryConfidence: {
      column: "category_confidence",
      kind: "enum",
      values: ["very_high", "high", "medium", "low", "unknown"],
      nullable: true,
      editable: false,
    },
    logoUrl: { column: "logo_url", kind: "text", nullable: true, editable: false },
    counterparty: { column: "counterparty", kind: "text", nullable: true, editable: false },
    syncedNotes: { column: "notes", kind: "text", editable: false },
    syncedReviewed: { column: "reviewed", kind: "boolean", editable: false },
    pending: { column: "pending", kind: "boolean", editable: false },
    categoryId: {
      column: "transaction_overrides.category_id",
      kind: "ref",
      relation: "category",
      nullable: true,
      editable: true,
    },
    categoryFromUser: {
      column: "transaction_overrides.category_override",
      kind: "boolean",
      editable: false,
    },
    notes: {
      column: "transaction_overrides.notes",
      kind: "text",
      maxLength: MAX_NOTES,
      editable: true,
    },
    reviewed: { column: "transaction_overrides.reviewed", kind: "boolean", editable: true },
    countAsSpending: {
      column: "transaction_overrides.count_as_spending",
      kind: "boolean",
      editable: true,
    },
    goalId: {
      column: "transaction_overrides.goal_id",
      kind: "ref",
      relation: "goal",
      nullable: true,
      editable: true,
    },
    tagIds: { column: "transaction_tags.tag_id", kind: "refs", relation: "tag", editable: false },
  },
  internal: [
    ...DETAIL_FIELDS.map((f) => `transactions.${f}`),
    "transaction_overrides.transaction_id",
    "transaction_overrides.updated_at",
    "transaction_tags.transaction_id",
  ],
} as const satisfies ObjectDefinition;
