import type { BankAccount, BankDetails } from "@finances/core";
import { type PlaidAccount, type PlaidLocation, type PlaidTransaction, prefixed } from "./map.ts";

const LOCATION_FIELDS = ["city", "region", "country", "lat", "lon"] as const;

const locationJson = (location?: PlaidLocation | null) => {
  const kept = Object.fromEntries(
    LOCATION_FIELDS.flatMap((f) => (location?.[f] == null ? [] : [[f, location[f]]])),
  );
  return Object.keys(kept).length > 0 ? JSON.stringify(kept) : null;
};

export const bankDetails = (t: PlaidTransaction): BankDetails => {
  const counterparty = t.counterparties?.[0];
  return {
    authorized_date: t.authorized_date ?? null,
    authorized_datetime: t.authorized_datetime ?? null,
    datetime: t.datetime ?? null,
    location_json: locationJson(t.location),
    payment_channel: t.payment_channel ?? null,
    merchant_entity_id: t.merchant_entity_id ?? null,
    website: t.website ?? null,
    counterparty_type: counterparty?.type ?? null,
    counterparty_logo_url: counterparty?.logo_url ?? null,
    counterparty_website: counterparty?.website ?? null,
    category_primary: t.personal_finance_category?.primary ?? null,
    original_description: t.original_description ?? null,
  };
};

const toCents = (dollars: number | null | undefined) =>
  dollars == null ? null : Math.round(dollars * 100);

export const accountDetailsById = (accounts: PlaidAccount[]) =>
  new Map(accounts.map((a) => [prefixed(a.account_id), accountDetails(a)]));

const accountDetails = (
  a: PlaidAccount,
): Pick<BankAccount, "available_cents" | "credit_limit_cents" | "persistent_account_id"> => ({
  available_cents: toCents(a.balances.available),
  credit_limit_cents: toCents(a.balances.limit),
  persistent_account_id: a.persistent_account_id ?? null,
});
