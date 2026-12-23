import type { AccountType } from "@finances/core";

export const ACCOUNT_TYPES: { type: AccountType; label: string }[] = [
  { type: "cash", label: "Cash" },
  { type: "investment", label: "Investments" },
  { type: "credit", label: "Credit cards" },
  { type: "loan", label: "Loans" },
  { type: "other", label: "Other" },
];
