import type { ChangeActor, Command, Op } from "@finances/core";

export const SYNC_ACTOR: ChangeActor = { kind: "sync", source: "plaid" };
export const MONARCH_ACTOR: ChangeActor = { kind: "sync", source: "monarch" };

interface FakeRow {
  id: string;
  amount: number;
  merchant?: string;
}

export interface FakeChunk {
  rows: FakeRow[];
  remove?: string[];
  closeAccount?: string;
  link?: { plaidAccountId: string; monarchAccountId: string };
}

const rowValues = (r: FakeRow) => ({
  account_id: "a1",
  date: "2030-01-20",
  amount_cents: r.amount,
  merchant: r.merchant ?? "Plaid Cafe",
  raw_description: "PLAID CAFE",
  category_id: null,
  notes: "",
  pending: 0,
  reviewed: 0,
  provider_category: null,
  logo_url: null,
  counterparty: null,
  category_confidence: null,
});

export const fakeApply: Command<FakeChunk> = {
  name: "fake_apply_bank_changes",
  object: "transaction",
  destructive: true,
  parse: (raw) => ({ ok: true, value: raw as FakeChunk }),
  reads: () => [],
  plan: (_, input) => {
    const ops: Op[] = [
      ...input.rows.map(
        (r): Op => ({
          kind: "upsert",
          table: "transactions",
          key: { id: r.id },
          values: rowValues(r),
        }),
      ),
      ...(input.remove ?? []).flatMap((id): Op[] => [
        { kind: "delete", table: "transaction_tags", key: { transaction_id: id } },
        { kind: "delete", table: "transaction_overrides", key: { transaction_id: id } },
        { kind: "delete", table: "transactions", key: { id } },
      ]),
      ...(input.closeAccount
        ? [
            {
              kind: "update",
              table: "accounts",
              key: { id: input.closeAccount },
              values: { closed_on: "2030-01-31", source: "plaid" },
            } as Op,
          ]
        : []),
      ...(input.link
        ? [
            {
              kind: "upsert",
              table: "plaid_account_links",
              key: { plaid_account_id: input.link.plaidAccountId },
              values: {
                item_id: "item1",
                monarch_account_id: input.link.monarchAccountId,
                confirmed_at: "2030-01-31T00:00:00Z",
              },
            } as Op,
          ]
        : []),
    ];
    return { ok: true, plan: { ops, preview: [] } };
  },
};
