import type { Category, Transaction } from "../domain.ts";

type Money = "pay" | "bill" | "everyday" | "other" | "never";

export interface Traits {
  money: Money;
  insurance: boolean;
}

const BILL_CODE =
  /^(RENT_AND_UTILITIES|LOAN_PAYMENTS|GENERAL_SERVICES_INSURANCE|PERSONAL_CARE_GYMS|ENTERTAINMENT_(TV|MUSIC))/;
const CONSUMED_CODE = /^(FOOD_AND_DRINK|TRANSPORTATION)/;
const SHOP_CODE =
  /^(GENERAL_MERCHANDISE|TRAVEL|HOME_IMPROVEMENT|MEDICAL|BANK_FEES|PERSONAL_CARE|ENTERTAINMENT)/;
const BILL_NAME =
  /\brent\b|mortgage|loan|insurance|electric|utilit|water|internet|cable|phone|gym|fitness|subscription|membership|software|streaming|child ?care|tuition/;
const CONSUMED_NAME =
  /grocer|restaurant|dining|fast food|coffee|cafe|\bbars?\b|liquor|alcohol|^gas$|gas station|fuel|transit|taxi|ride|parking|toll/;
const SHOP_NAME = /shopping|clothing|electronics|travel|\batm\b|cash|gift/;
const EVIDENCE = /\bsubscr|\bmembership\b|\bsub\s*$/i;
const CASH_CODE = /^TRANSFER_OUT_WITHDRAWAL/;
const CASH_NAME = /\batm\b|^cash$|cash withdrawal/;
const CASH_TEXT = /\batm\b|\bcash (withdrawal|machine|wd)\b/i;
const NOT_PAY_CODE = /^(TRANSFER_|INCOME_(INTEREST|DIVIDENDS|TAX_REFUND))/;
const NOT_PAY_NAME = /interest|dividend|reward|cash ?back|refund|reimburse|payback|gift|other/;

export const isCashWithdrawal = (t: Transaction, categories: Map<string, Category>): boolean =>
  t.amountCents < 0 &&
  (CASH_CODE.test(t.providerCategory ?? "") ||
    CASH_NAME.test(categories.get(t.categoryId ?? "")?.name.toLowerCase() ?? "") ||
    CASH_TEXT.test(t.rawDescription) ||
    CASH_TEXT.test(t.merchant));

const moneyIn = (code: string, category: Category | undefined): Money => {
  const name = category?.name.toLowerCase() ?? "";
  if (NOT_PAY_CODE.test(code) || NOT_PAY_NAME.test(name)) return "never";
  return code.startsWith("INCOME_") || category?.kind === "income" ? "pay" : "never";
};

const moneyOut = (
  code: string,
  category: Category | undefined,
  { listed, mine }: Standing,
): Money => {
  const name = category?.name.toLowerCase() ?? "";
  if (code === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" || /credit card/.test(name)) return "never";
  if (BILL_NAME.test(name) || category?.variability === "fixed") return "bill";
  const consumed = CONSUMED_NAME.test(name) || CONSUMED_CODE.test(code);
  if (listed && (mine || !consumed)) return "bill";
  if (category?.kind === "transfer") return "never";
  if (CONSUMED_NAME.test(name)) return "never";
  if (SHOP_NAME.test(name)) return "everyday";
  if (BILL_CODE.test(code)) return "bill";
  if (code.startsWith("TRANSFER_") || CONSUMED_CODE.test(code)) return "never";
  return SHOP_CODE.test(code) ? "everyday" : "other";
};

interface Standing {
  listed: boolean;
  mine: boolean;
}

export const traitsOf = (
  rows: Transaction[],
  categories: Map<string, Category>,
  billCategories: Set<string>,
  mine: boolean,
): Traits => {
  const latest = [...rows].reverse();
  const code = latest.find((t) => t.providerCategory)?.providerCategory ?? "";
  const id = latest.find((t) => t.categoryId)?.categoryId ?? "";
  const category = categories.get(id);
  const income = (rows[0]?.amountCents ?? 0) > 0;
  const money = income
    ? moneyIn(code, category)
    : moneyOut(code, category, { listed: billCategories.has(id), mine });
  const said = !income && money !== "never" && rows.some((t) => EVIDENCE.test(t.rawDescription));
  return {
    money: said ? "bill" : money,
    insurance:
      code.startsWith("GENERAL_SERVICES_INSURANCE") || /insurance/i.test(category?.name ?? ""),
  };
};
