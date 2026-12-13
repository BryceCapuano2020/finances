import type { AccountType } from "@finances/core";
import { formatDollars, groupAccounts } from "@finances/core";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { patchJson } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { NetWorthChart } from "../components/NetWorthChart.tsx";
import { Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { type AccountPatch, patchAccount } from "../lib/accountEdits.ts";
import { netWorth } from "../lib/networth.ts";
import { type AccountActions, AccountRow } from "./accounts/AccountRow.tsx";
import { usePlaidConnect } from "./connections/PlaidItems.tsx";
import { InvestmentSection } from "./investments/InvestmentSection.tsx";

const HISTORY_PREFIX = "monarch:history-";

const TYPES: { type: AccountType; label: string }[] = [
  { type: "cash", label: "Cash" },
  { type: "investment", label: "Investments" },
  { type: "credit", label: "Credit cards" },
  { type: "loan", label: "Loans" },
  { type: "other", label: "Other" },
];

export const Accounts = () => {
  const { allAccounts, plaidItems, demo, editSnapshot } = useData();
  const { connect } = usePlaidConnect();
  const [error, run] = useAction();
  const [showHidden, setShowHidden] = useState(false);
  const real = allAccounts.filter((a) => !a.id.startsWith(HISTORY_PREFIX));
  const hiddenCount = real.filter((a) => a.hidden).length;

  const save = (id: string, patch: AccountPatch) =>
    run(() =>
      editSnapshot(
        (s) => ({ ...s, accounts: patchAccount(s.accounts, id, patch) }),
        () => patchJson(`/api/accounts/${id}`, patch),
      ),
    );

  const actions: AccountActions = {
    rename: (id, userName) => save(id, { userName }),
    setHidden: (id, hidden) => save(id, { hidden }),
    live: !demo,
    reconnect: (a) => {
      const item = plaidItems.find((i) => i.error && i.institutionName === a.institution);
      return item ? () => connect("banking", item.itemId) : null;
    },
  };

  return (
    <>
      <PageHead title="Wealth">
        {hiddenCount > 0 ? (
          <Button
            variant="ghost"
            aria-pressed={showHidden}
            onClick={() => setShowHidden((v) => !v)}
          >
            {showHidden ? (
              <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            {showHidden ? "Hide hidden" : "Show hidden"}
            <span className="num">{hiddenCount}</span>
          </Button>
        ) : null}
      </PageHead>
      <ErrorText message={error} />
      <NetWorthChart />
      <InvestmentSection full />
      {TYPES.map(({ type, label }) => {
        const ofType = real.filter((a) => a.type === type);
        const grouped = groupAccounts(ofType.filter((a) => !a.hidden));
        const counted = [...grouped.assets, ...grouped.debts];
        const list = showHidden ? [...counted, ...ofType.filter((a) => a.hidden)] : counted;
        if (list.length === 0) return null;
        return (
          <Card
            key={type}
            title={label}
            aside={<span className="num muted small">{formatDollars(netWorth(counted))}</span>}
            flush
          >
            <Scroll>
              <table className="t accounts-grid">
                <colgroup>
                  <col />
                  <col className="c-institution" />
                  <col className="c-source" />
                  <col className="c-balance" />
                  <col className="c-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Institution</th>
                    <th scope="col">Source</th>
                    <th scope="col" className="r">
                      Balance
                    </th>
                    <th scope="col" className="r">
                      <span className="sr">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((a) => (
                    <AccountRow key={a.id} account={a} actions={actions} />
                  ))}
                </tbody>
              </table>
            </Scroll>
          </Card>
        );
      })}
    </>
  );
};
