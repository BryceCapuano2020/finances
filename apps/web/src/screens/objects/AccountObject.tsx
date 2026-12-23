import {
  accountHoldings,
  accountRowIds,
  accountRowName,
  accountTransactions,
  addDays,
  isImportedTotal,
  paybackNet,
} from "@finances/core";
import { useEffect, useMemo } from "react";
import { Sparkline } from "../../charts/Sparkline.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { SPARK_DAYS, useAccountHistory } from "../../hooks/useAccountHistory.ts";
import { useActivity } from "../../hooks/useActivity.ts";
import { balanceSeries } from "../../lib/accountData.ts";
import { accountBalance, formatDollars, rowShown } from "../../lib/format.ts";
import { buildHash, queryToParams } from "../../lib/hashRoute.ts";
import { brandTransactions, coreSnapshot, coreTransactions } from "../../lib/merchant.ts";
import { transferIds } from "../../lib/paybacks.ts";
import { replace } from "../../router.ts";
import { AccountLogo } from "../accounts/AccountLogo.tsx";
import { AgeFigure } from "../accounts/AgeFigure.tsx";
import { RenameField, renamedTo } from "../accounts/RenameField.tsx";
import { ACCOUNT_TYPES } from "../accounts/types.ts";
import { useAccountChecks, useSaveAccount } from "../accounts/useAccounts.ts";
import type { ObjectProps } from "./ObjectView.tsx";
import { useTxList } from "./useTxList.tsx";

const LATEST = 10;

export const AccountObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, allAccounts, today } = useData();
  const account = allAccounts.find((a) => a.id === id && !a.closedOn && !isImportedTotal(a));
  const target = useMemo(() => ({ kind: "account" as const, id }), [id]);
  const history = useActivity(null, target);
  const balances = useAccountHistory(SPARK_DAYS, true);
  const checks = useAccountChecks();
  const save = useSaveAccount();
  const toast = useToast();
  const source = useMemo(
    () => ({ accounts: allAccounts, transactions: coreTransactions(snapshot.transactions) }),
    [allAccounts, snapshot.transactions],
  );
  const rows = useMemo(
    () => brandTransactions(accountTransactions(source, id).slice(0, LATEST)),
    [source, id],
  );
  const nets = useMemo(() => {
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
    return new Map(rows.map((t) => [t.id, paybackNet(t, snapshot.paybackLinks ?? [], byId)]));
  }, [rows, snapshot.transactions, snapshot.paybackLinks]);
  const list = useTxList(rows, nets, transferIds(snapshot.transferPairs));
  const gone = !account && variant === "page";
  useEffect(() => {
    if (gone) queueMicrotask(() => replace("#/wealth"));
  }, [gone]);
  if (!account) return null;

  const name = accountRowName(account);
  const holdings = account.type === "investment" ? accountHoldings(coreSnapshot(snapshot), id) : [];
  const series = balanceSeries(balances.rows, account, checks.linkedOn(account), {
    from: addDays(today, -SPARK_DAYS),
    to: today,
    checkedOn: checks.checkedAt(account).slice(0, 10),
  });
  const write = (userName: string | null) =>
    save(id, { userName }).then(
      () => {
        history.retry();
        return true;
      },
      () => {
        toast.show("Could not save. Try again.");
        return false;
      },
    );
  const rename = (draft: string) => {
    const userName = renamedTo(draft, name);
    if (userName === undefined) return;
    const before = account.userName ?? null;
    void write(userName).then((saved) => {
      if (saved) toast.show("Renamed", { label: "Undo", run: () => void write(before) });
    });
  };

  return (
    <>
      <ObjectLayout
        variant={variant}
        target={target}
        label={`${name} details`}
        icon={<AccountLogo institution={account.institution} />}
        name={name}
        figure={{
          label: "Balance",
          cents: rowShown(account.balanceCents),
          format: (cents) => accountBalance(account, cents),
        }}
        nameEditor={(close) => (
          <RenameField
            value={name}
            label={`Name for ${name}`}
            onSave={(draft) => {
              close();
              rename(draft);
            }}
            onCancel={close}
          />
        )}
        onClose={onClose}
      >
        <div className="obj-props">
          <PropertyRow label="Institution">{account.institution}</PropertyRow>
          <PropertyRow label="Type">
            {ACCOUNT_TYPES.find((t) => t.type === account.type)?.label}
          </PropertyRow>
          <PropertyRow label="Updated">
            <AgeFigure account={account} checks={checks} />
          </PropertyRow>
        </div>
        {series.length > 1 ? (
          <div className="obj-chart-wrap">
            <div className="obj-chart-head">
              <span className="label">Last 90 days</span>
            </div>
            <Sparkline
              values={series}
              width={520}
              height={120}
              label={`${name} balance, 90 days`}
            />
          </div>
        ) : null}
        {holdings.length > 0 ? (
          <ObjectSection title="Holdings">
            <ul className="obj-rows">
              {holdings.map((h) => (
                <li className="obj-row" key={h.symbol} data-holding={h.symbol}>
                  <span className="obj-row-main">{h.symbol}</span>
                  <span className="num">{formatDollars(h.valueCents)}</span>
                </li>
              ))}
            </ul>
          </ObjectSection>
        ) : null}
        {rows.length > 0 ? (
          <ObjectSection
            title="Transactions"
            aside={
              <a
                className="obj-all"
                href={buildHash(
                  "/spending/transactions",
                  queryToParams({ accountIds: accountRowIds(source, id) }),
                )}
                data-all-transactions
              >
                All transactions
              </a>
            }
          >
            <div className="obj-tx" data-account-transactions>
              {list.days}
            </div>
          </ObjectSection>
        ) : null}
        <ObjectSection title="History">
          <HistoryList
            batches={history.batches}
            nameOf={history.nameOf}
            busyId={history.busyId}
            status={history.status}
            onRetry={history.retry}
            onUndo={history.undo}
          />
        </ObjectSection>
      </ObjectLayout>
      {list.drawer}
    </>
  );
};
