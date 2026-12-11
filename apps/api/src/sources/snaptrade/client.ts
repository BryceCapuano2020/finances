import type { Env } from "../../env.ts";
import { sign } from "./sign.ts";

export const SNAPTRADE_BASE = "https://api.snaptrade.com";

export interface SnapTradeUser {
  userId: string;
  userSecret: string;
}

export type Fetch = typeof fetch;

export const snaptradeClient = (
  env: Pick<Env, "SNAPTRADE_CLIENT_ID" | "SNAPTRADE_CONSUMER_KEY">,
  fetchFn: Fetch = fetch,
  now: () => number = () => Date.now(),
) => ({
  async call<T>(
    method: "GET" | "POST",
    path: string,
    user: SnapTradeUser | null,
    body?: unknown,
  ): Promise<T> {
    const params: Record<string, string> = {
      clientId: env.SNAPTRADE_CLIENT_ID,
      timestamp: String(Math.floor(now() / 1000)),
    };
    if (user) {
      params.userId = user.userId;
      params.userSecret = user.userSecret;
    }
    const query = Object.entries(params)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    const signature = await sign(env.SNAPTRADE_CONSUMER_KEY, path, query, body);
    const res = await fetchFn(`${SNAPTRADE_BASE}${path}?${query}`, {
      method,
      headers: { Signature: signature, "Content-Type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`SnapTrade ${method} ${path} failed with ${res.status}`);
    return (await res.json()) as T;
  },
});

export type SnapTradeClient = ReturnType<typeof snaptradeClient>;
