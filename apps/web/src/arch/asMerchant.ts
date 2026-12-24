import type { Merchant } from "../lib/merchant.ts";

/** Test data only: the app gets its merchants from branded snapshots. */
export const asMerchant = (text: string): Merchant => text as unknown as Merchant;
