import type { Transaction } from "../domain.ts";
import { bankMerchantOf } from "../merchant/source.ts";
import { withoutTrailer } from "../review/venmo.ts";
import { BANK_WORDS, looselySame, words } from "../sync/words.ts";

const BOOKING_STATES = [
  "auth",
  "authorized",
  "authorised",
  "preauth",
  "pending",
  "posted",
  "done",
  "hold",
];
const SAYS_NO_SHOP = new Set([...BANK_WORDS, ...BOOKING_STATES]);

const shopWords = (t: Transaction): string => {
  const merchant = words(bankMerchantOf(t));
  return [...words(withoutTrailer(t.rawDescription))]
    .filter((w) => !/\d/.test(w) && !SAYS_NO_SHOP.has(w) && !merchant.has(w))
    .join(" ");
};

/** The two bank texts name the same shop, or one of them names none. */
export const mayBeOneShop = (a: Transaction, b: Transaction): boolean =>
  looselySame(shopWords(a), shopWords(b));
