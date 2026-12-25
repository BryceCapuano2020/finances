import type { Env } from "../../env.ts";
import { type PlaidConfig, type PlaidDeps, plaidConfig } from "./client.ts";
import { matchingSession, waitingAccounts } from "./held.ts";
import { type PlaidItem, plaidItems } from "./items.ts";
import { type Confirmation, startHeldLink } from "./link-confirm.ts";
import { reviewLink } from "./link-preview.ts";

export const linkDeps = (env: Env, deps: PlaidDeps, { api, vault }: PlaidConfig) => ({
  api,
  db: env.DB,
  items: plaidItems(env.DB, vault),
  now: (deps.now ?? (() => new Date()))(),
  timeZone: env.APP_TIME_ZONE,
});

type Refusal = { ok: false; status: 404 | 409 | 503; error: string };

const refused = (status: Refusal["status"], error: string): Refusal => ({
  ok: false,
  status,
  error,
});

/** What the routes and an assistant tool do with the accounts that wait at a live bank. */
export const heldActions = (env: Env, deps: PlaidDeps = {}) => {
  const withItem = async <T>(
    itemId: string,
    work: (at: ReturnType<typeof linkDeps>, item: PlaidItem) => Promise<T>,
  ) => {
    const config = await plaidConfig(env, deps);
    if (!config) return refused(503, "Plaid not configured");
    const at = linkDeps(env, deps, config);
    const item = await at.items.get(itemId);
    return item ? work(at, item) : refused(404, "Unknown item");
  };
  const discardable = (itemId: string) =>
    withItem(itemId, async (at) => {
      if (await matchingSession(at.db, itemId)) return refused(409, "Linking is running");
      const waiting = await waitingAccounts(at.db, itemId);
      if (!waiting.size) return refused(409, "Nothing is waiting");
      return { ok: true as const, waiting: [...waiting], db: at.db, now: at.now };
    });
  return {
    discardable,
    preview: (itemId: string) =>
      withItem(itemId, async (at, item) => ({
        ok: true as const,
        preview: await reviewLink(
          at.api,
          at.db,
          item,
          at.now,
          at.items,
          await waitingAccounts(at.db, itemId),
        ),
      })),
    confirm: (itemId: string, body: Confirmation) =>
      withItem(itemId, async (at, item) => {
        const started = await startHeldLink(at, item, body);
        return started.ok ? started : { ...refused(409, started.error), stale: "stale" in started };
      }),
    discard: async (itemId: string) => {
      const found = await discardable(itemId);
      if (!found.ok) return found;
      await found.db
        .prepare(
          `UPDATE plaid_held_accounts SET dismissed_at = ?
           WHERE account_id IN (SELECT value FROM json_each(?))`,
        )
        .bind(found.now.toISOString(), JSON.stringify(found.waiting))
        .run();
      return { ok: true as const };
    },
  };
};
