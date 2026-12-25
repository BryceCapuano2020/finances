import { type DbCost, emptyDbCost } from "@finances/core";
import { guardedD1, keepUnguarded } from "../db/write/guarded.ts";
import type { Env } from "../env.ts";
import { meteredD1 } from "./metered-d1.ts";

export const meterEnv = (env: Env): { env: Env; cost: DbCost } => {
  const cost = emptyDbCost();
  if (!env.DB) return { env, cost };
  const DB = meteredD1(guardedD1(env.DB), cost);
  keepUnguarded(DB, meteredD1(env.DB, cost));
  return { env: { ...env, DB }, cost };
};
