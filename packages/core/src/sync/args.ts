import type { Args } from "../objects/args.ts";

const nullableText = { kind: "text", nullable: true } as const;

export const detailFields: Args = {
  authorized_date: { kind: "date", nullable: true, optional: true },
  ...Object.fromEntries(
    [
      "authorized_datetime",
      "datetime",
      "location_json",
      "payment_channel",
      "merchant_entity_id",
      "website",
      "counterparty_type",
      "counterparty_logo_url",
      "counterparty_website",
      "category_primary",
      "original_description",
    ].map((name) => [name, { ...nullableText, optional: true }]),
  ),
};

const bankRowFields: Args = {
  id: { kind: "id" },
  account_id: { kind: "id" },
  date: { kind: "date" },
  amount_cents: { kind: "cents" },
  pending: { kind: "boolean" },
  merchant: { kind: "text", maxLength: 500 },
  raw_description: { kind: "text", maxLength: 500 },
  provider_category: nullableText,
  category_confidence: {
    kind: "enum",
    values: ["very_high", "high", "medium", "low", "unknown"],
    nullable: true,
  },
  logo_url: nullableText,
  counterparty: nullableText,
  pending_transaction_id: { kind: "id", nullable: true },
  ...detailFields,
};

export const MAX_SYNC_ROWS = 1_000;

export const bankRows = {
  kind: "list",
  of: { kind: "object", fields: bankRowFields },
  maxItems: MAX_SYNC_ROWS,
} as const;
export const ids = { kind: "list", of: { kind: "id" } } as const;

export const waitingArg = {
  kind: "list",
  of: { kind: "object", fields: { from: { kind: "id" }, to: { kind: "id" } } },
  optional: true,
} as const;
