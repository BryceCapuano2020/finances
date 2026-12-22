import { liveEntries } from "../budget/dues.ts";
import { monthOf } from "../dates.ts";
import type { Account, Detector, Insight, Snapshot } from "../domain.ts";
import { formatDollars } from "../money.ts";

const FEE_WORD = /\bfees?\b/i;
const MIN_CENTS = 50000;
const MIN_INSTITUTION_LENGTH = 3;

const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

const issuerFor = (accounts: Account[], merchant: string): Account | undefined => {
  const name = squash(merchant);
  return accounts.find((a) => {
    const institution = squash(a.institution);
    return institution.length >= MIN_INSTITUTION_LENGTH && name.includes(institution);
  });
};

interface Candidate {
  keyPart: string;
  id: string;
  merchant: string;
  amountCents: number;
  categoryId: string | null;
}

const candidates = (snapshot: Snapshot): Candidate[] => [
  ...snapshot.transactions.map((t) => ({ ...t, keyPart: `tx:${t.id}` })),
  ...liveEntries(snapshot, monthOf(snapshot.asOf)).map((e) => ({
    ...e,
    merchant: e.name,
    keyPart: `stream:${e.id}`,
  })),
];

export const misfiledPayments: Detector = (snapshot) => {
  const creditAccounts = snapshot.accounts.filter((a) => a.type === "credit");
  const insights: Insight[] = [];
  for (const item of candidates(snapshot)) {
    const category = snapshot.categories.find((c) => c.id === item.categoryId);
    if (!category || !FEE_WORD.test(category.name)) continue;
    if (Math.abs(item.amountCents) <= MIN_CENTS) continue;
    const issuer = issuerFor(creditAccounts, item.merchant);
    if (!issuer) continue;
    const amount = Math.abs(item.amountCents);
    insights.push({
      key: `data_hygiene:misfiled_payment:${item.keyPart}`,
      kind: "data_hygiene",
      severity: "act",
      label: item.merchant,
      title: `${formatDollars(amount)} payment to ${issuer.institution} filed as ${category.name}`,
      detail: `The merchant matches the ${issuer.institution} card. A card payment belongs under transfers.`,
      figures: [
        { label: "Amount", cents: amount },
        { label: "Category", value: category.name },
      ],
      subjectIds: [item.id, category.id, issuer.id],
    });
  }
  return insights;
};
