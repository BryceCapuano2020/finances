import type { AccountType } from "@finances/core";
import { addDays, groupAccounts, isDebt } from "@finances/core";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { patchJson } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { NetWorthChart } from "../components/NetWorthChart.tsx";
import { useToast } from "../components/Toast.tsx";
import { Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { SPARK_DAYS, useAccountHistory } from "../hooks/useAccountHistory.ts";
import { useAction } from "../hooks/useAction.ts";
import { balanceSeries } from "../lib/accountData.ts";
import { type AccountPatch, patchAccount } from "../lib/accountEdits.ts";
import { formatBalance, formatCents, rowShown, totalShown } from "../lib/format.ts";
import { accountCheckAt, itemFor, needsSignIn } from "../lib/lastCheck.ts";
import { type AccountActions, AccountRow } from "./accounts/AccountRow.tsx";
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
  const { allAccounts, editSnapshot, today, nowMs, plaidItems } = useData();
  const { rows: history } = useAccountHistory();
  const toast = useToast();
  const [error, run] = useAction();
  const [showHidden, setShowHidden] = useState(false);
  const refocus = useRef<number | null>(null);
  const restored = useRef<string | null>(null);
  const real = allAccounts.filter((a) => !a.id.startsWith(HISTORY_PREFIX) && !a.closedOn);
  const hiddenCount = real.filter((a) => a.hidden).length;

  useEffect(() => {
    if (hiddenCount === 0) setShowHidden(false);
  }, [hiddenCount]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per accounts change to settle focus
  useEffect(() => {
    const id = restored.current;
    if (id !== null) {
      restored.current = null;
      document.querySelector<HTMLElement>(`a[data-account-id="${id}"]`)?.focus();
      return;
    }
    const index = refocus.current;
    if (index === null) return;
    refocus.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const hides = document.querySelectorAll<HTMLElement>('main button[aria-label^="Hide "]');
    const next =
      hides[Math.min(index, hides.length - 1)] ??
      document.querySelector<HTMLElement>(".page-toggle");
    (next ?? document.querySelector<HTMLElement>("main h1"))?.focus({ preventScroll: true });
  }, [allAccounts]);

  const save = (id: string, patch: AccountPatch) =>
    run(() =>
      editSnapshot(
        (s) => ({ ...s, accounts: patchAccount(s.accounts, id, patch) }),
        () => patchJson(`/api/accounts/${id}`, patch),
      ),
    );

  const actions: AccountActions = {
    rename: (id, userName) => save(id, { userName }),
    setHidden: (id, hidden, name) => {
      if (hidden) {
        refocus.current = [
          ...document.querySelectorAll('main button[aria-label^="Hide "]'),
        ].findIndex((b) => b.getAttribute("aria-label") === `Hide ${name}`);
        toast.show(`${name} hidden`, {
          label: "Undo",
          run: () => {
            restored.current = id;
            save(id, { hidden: false });
          },
        });
      }
      save(id, { hidden });
    },
    today,
    nowMs,
    checkedAt: (a) => accountCheckAt(a, plaidItems),
    needsSignIn: (a) => needsSignIn(a, plaidItems),
    linkedOn: (a) => itemFor(a, plaidItems)?.createdAt.slice(0, 10),
  };

  return (
    <>
      <PageHead title="Wealth">
        {hiddenCount > 0 ? (
          <Button
            variant="ghost"
            className="page-toggle"
            aria-pressed={showHidden}
            onClick={() => setShowHidden((v) => !v)}
          >
            {showHidden ? (
              <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            Hidden
            <span className="num">{hiddenCount}</span>
          </Button>
        ) : null}
      </PageHead>
      <ErrorText message={error} />
      <NetWorthChart />
      <InvestmentSection full />
      {TYPES.map(({ type, label }) => {
        const ofType = real.filter((a) => a.type === type);
        const grouped = groupAccounts(showHidden ? ofType : ofType.filter((a) => !a.hidden));
        const list = [...grouped.assets, ...grouped.debts];
        const counted = list.filter((a) => !a.hidden);
        const shown = new Map(counted.map((a) => [a.id, rowShown(a.balanceCents)]));
        if (list.length === 0) return null;
        return (
          <Card key={type} title={label} flush>
            <Scroll>
              <table className="t accounts-grid">
                <colgroup>
                  <col />
                  <col className="c-institution" />
                  <col className="c-age" />
                  <col className="c-spark" />
                  <col className="c-balance" />
                  <col className="c-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Institution</th>
                    <th scope="col">Updated</th>
                    <th scope="col">
                      <span className="sr">Last 90 days</span>
                    </th>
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
                    <AccountRow
                      key={a.id}
                      account={a}
                      actions={actions}
                      shownCents={shown.get(a.id)}
                      series={balanceSeries(history, a, actions.linkedOn(a), {
                        from: addDays(today, -SPARK_DAYS),
                        to: today,
                        checkedOn: actions.checkedAt(a).slice(0, 10),
                      })}
                    />
                  ))}
                </tbody>
                {counted.length > 0 ? (
                  <tfoot>
                    <tr>
                      <th scope="row">Total</th>
                      <td />
                      <td />
                      <td />
                      <td className="num r balance">
                        {(isDebt({ type }) ? formatCents : formatBalance)(
                          totalShown(counted.map((a) => a.balanceCents)),
                        )}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </Scroll>
          </Card>
        );
      })}
    </>
  );
};
