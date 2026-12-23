import { patchJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import { type AccountPatch, patchAccount } from "../../lib/accountEdits.ts";
import { accountCheckAt, itemFor, needsSignIn } from "../../lib/lastCheck.ts";
import type { AccountChecks } from "./AgeFigure.tsx";

export const useAccountChecks = (): AccountChecks => {
  const { today, nowMs, plaidItems } = useData();
  return {
    today,
    nowMs,
    checkedAt: (a) => accountCheckAt(a, plaidItems),
    needsSignIn: (a) => needsSignIn(a, plaidItems),
    linkedOn: (a) => itemFor(a, plaidItems)?.createdAt.slice(0, 10),
  };
};

export const useSaveAccount = () => {
  const { editSnapshot } = useData();
  return (id: string, patch: AccountPatch, ifNamed?: string | null) => {
    let movedOn = false;
    return editSnapshot(
      (s) => {
        const named = s.accounts.find((a) => a.id === id)?.userName ?? null;
        movedOn = ifNamed !== undefined && named !== ifNamed;
        return movedOn ? s : { ...s, accounts: patchAccount(s.accounts, id, patch) };
      },
      () => (movedOn ? Promise.resolve() : patchJson(`/api/accounts/${id}`, patch)),
    );
  };
};
