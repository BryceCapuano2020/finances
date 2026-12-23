export interface WebhookEvent {
  webhook_type: string;
  webhook_code: string;
  item_id?: string;
  error?: { error_code?: string } | null;
  historical_update_complete?: boolean;
  consent_expiration_time?: string | null;
}

export interface ItemPatch {
  error?: string | null;
  consentExpiresAt?: string;
  historyReady?: true;
  newAccounts?: boolean;
}

export interface Effect {
  sync: boolean;
  patch: ItemPatch;
}

const DISCONNECT_DAYS = 7;

const inDays = (now: Date, days: number) =>
  new Date(now.getTime() + days * 86_400_000).toISOString();

const RULES: Record<string, (e: WebhookEvent, now: Date) => Effect> = {
  "TRANSACTIONS:SYNC_UPDATES_AVAILABLE": (e) => ({
    sync: true,
    patch: e.historical_update_complete ? { historyReady: true } : {},
  }),
  "HOLDINGS:DEFAULT_UPDATE": () => ({ sync: true, patch: {} }),
  "INVESTMENTS_TRANSACTIONS:DEFAULT_UPDATE": () => ({ sync: true, patch: {} }),
  "ITEM:ERROR": (e) => ({ sync: false, patch: { error: e.error?.error_code ?? "ITEM_ERROR" } }),
  "ITEM:LOGIN_REPAIRED": () => ({ sync: true, patch: { error: null } }),
  "ITEM:PENDING_EXPIRATION": (e, now) => ({
    sync: false,
    patch: { consentExpiresAt: e.consent_expiration_time ?? inDays(now, DISCONNECT_DAYS) },
  }),
  "ITEM:PENDING_DISCONNECT": (_e, now) => ({
    sync: false,
    patch: { consentExpiresAt: inDays(now, DISCONNECT_DAYS) },
  }),
  "ITEM:USER_PERMISSION_REVOKED": () => ({
    sync: false,
    patch: { error: "USER_PERMISSION_REVOKED" },
  }),
  "ITEM:USER_ACCOUNT_REVOKED": () => ({ sync: false, patch: { error: "USER_ACCOUNT_REVOKED" } }),
  "ITEM:NEW_ACCOUNTS_AVAILABLE": () => ({ sync: false, patch: { newAccounts: true } }),
};

export const webhookEffect = (event: WebhookEvent, now: Date): Effect | null =>
  RULES[`${event.webhook_type}:${event.webhook_code}`]?.(event, now) ?? null;
