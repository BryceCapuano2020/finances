import type { Snapshot } from "../domain.ts";
import { pinUnposted } from "../flows/never-posted.ts";

export const scopeSnapshot = (
  snapshot: Snapshot,
  allows: (accountId: string) => boolean,
): Snapshot => {
  const judged = pinUnposted(snapshot);
  const transactions = judged.transactions.filter((t) => allows(t.accountId));
  const kept = new Set(transactions.map((t) => t.id));
  return {
    ...judged,
    ...(judged.evidence ? { evidence: judged.evidence.filter((t) => allows(t.accountId)) } : {}),
    accounts: snapshot.accounts.filter((a) => allows(a.id)),
    transactions,
    ...(snapshot.older
      ? {
          older: {
            ...snapshot.older,
            totals: snapshot.older.totals.filter((t) => allows(t.accountId)),
          },
        }
      : {}),
    holdings: snapshot.holdings.filter((h) => allows(h.accountId)),
    recurring: snapshot.recurring.filter((r) => r.accountId === null || allows(r.accountId)),
    ...(snapshot.schedule
      ? {
          schedule: snapshot.schedule.filter((e) => e.accountId === null || allows(e.accountId)),
        }
      : {}),
    ...(snapshot.transferPairs
      ? {
          transferPairs: snapshot.transferPairs.filter(
            (p) => kept.has(p.outId) && kept.has(p.inId),
          ),
        }
      : {}),
    ...(snapshot.paybackLinks
      ? {
          paybackLinks: snapshot.paybackLinks.filter(
            (l) => kept.has(l.chargeId) && kept.has(l.paybackId),
          ),
        }
      : {}),
  };
};
