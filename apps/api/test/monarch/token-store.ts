import { oauthStore } from "../../src/db/oauth-store.ts";
import type { Tokens } from "../../src/sources/monarch/oauth.ts";

// The stored Monarch row, as tests read and seed it.
export const tokenStore = (db: D1Database) => {
  const store = oauthStore(db, "monarch");
  return {
    row: () => store.read(),
    tokens: async () => ((await store.read())?.tokens as Tokens | null | undefined) ?? null,
    async savePending(client: unknown, pkceVerifier: string, state: string, now: string) {
      const tokens = (await store.read())?.tokens ?? null;
      await store.write({ client, tokens, pkceVerifier, state }, now);
    },
    async saveTokens(tokens: Tokens, now: string) {
      const current = await store.read();
      if (current) await store.write({ ...current, tokens }, now);
    },
  };
};
