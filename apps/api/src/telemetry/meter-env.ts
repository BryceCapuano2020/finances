import { type DbCost, emptyDbCost } from "@finances/core";
import type { Env } from "../env.ts";
import { meteredD1 } from "./metered-d1.ts";

export const meterEnv = (env: Env): { env: Env; cost: DbCost } => {
  const cost = emptyDbCost();
  return { env: env.DB ? { ...env, DB: meteredD1(env.DB, cost) } : env, cost };
};
