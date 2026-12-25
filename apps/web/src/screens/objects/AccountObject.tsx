import {
  accountLead,
  accountRowName,
  addDays,
  closableByHand,
  isImportedTotal,
  paybackNet,
} from "@finances/core";
import { useEffect, useMemo } from "react";
import { Sparkline } from "../../charts/Sparkline.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { PlaceSkeleton } from "../../components/Skeleton.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { SPARK_DAYS, useAccountHistory } from "../../hooks/useAccountHistory.ts";
import { useAccountRows } from "../../hooks/useAccountRows.ts";
import { useActivity } from "../../hooks/useActivity.ts";
import { balanceSeries } from "../../lib/accountData.ts";
import { NOT_SAVED_TRY_AGAIN } from "../../lib/copy.ts";
import { shortDate } from "../../lib/dates.ts";
import { accountBalance, formatDollars, rowShown } from "../../lib/format.ts";
import { buildHash, objectPath, panelKey, queryToParams } from "../../lib/hashRoute.ts";
import { transferIds } from "../../lib/paybacks.ts";
import { readLocation, replace, setParams } from "../../router.ts";
import { AccountLogo } from "../accounts/AccountLogo.tsx";
import { AgeFigure } from "../accounts/AgeFigure.tsx";
import { CloseImported } from "../accounts/CloseImported.tsx";
import { RenameField, renamedTo } from "../accounts/RenameField.tsx";
import { ACCOUNT_TYPES } from "../accounts/types.ts";
import { useAccountChecks, useSaveAccount } from "../accounts/useAccounts.ts";
import { AccountReturns } from "./AccountReturns.tsx";
import { HoldingList } from "./HoldingList.tsx";
import type { ObjectProps } from "./ObjectView.tsx";
import { SetBalance } from "./SetBalance.tsx";
import { useTxList } from "./useTxList.tsx";

const accountHref = (id: string) => `#${objectPath({ kind: "account", id })}`;

const LATEST = 10;
const LIST_HEIGHT = 120;

export const AccountObject = ({ id, variant, onClose }: ObjectProps) => {
  const { allAccounts, today } = useData();
  const parts = allAccounts.filter((a) => a.partOf === id);
  const account = allAccounts.find(
    (a) => a.id === id && (!a.closedOn || parts.length > 0) && !isImportedTotal(a),
  );
  const whole = allAccounts.find((a) => a.id === account?.partOf);
  const target = useMemo(() => ({ kind: "account" as const, id }), [id]);
  const history = useActivity(null, target);
  const balances = useAccountHistory(SPARK_DAYS, true);
  const checks = useAccountChecks();
  const save = useSaveAccount();
  const toast = useToast();
  const { accountIds, read, all, loading, failed } = useAccountRows(id, LATEST);
  const rows = useMemo(() => all.slice(0, LATEST), [all]);
  const nets = useMemo(() => {
    const byId = new Map(read.transactions.map((t) => [t.id, t]));
    return new Map(rows.map((t) => [t.id, paybackNet(t, read.paybackLinks ?? [], byId)]));
  }, [rows, read]);
  const list = useTxList(rows, nets, transferIds(read.transferPairs), all, read);
  const lead = accountLead(allAccounts, id);
  const movedTo =
    lead !== id && allAccounts.some((a) => a.id === lead && !a.closedOn) ? lead : null;
  useEffect(() => {
    if (!movedTo) return;
    queueMicrotask(() => {
      const to = { kind: "account" as const, id: movedTo };
      if (variant === "page") replace(`#${objectPath(to)}`);
      else {
        const next = new URLSearchParams(readLocation().params);
        next.set(panelKey(to), movedTo);
        setParams(next, "replace");
      }
    });
  }, [movedTo, variant]);
  const gone = !account && !movedTo && variant === "page";
  useEffect(() => {
    if (gone) queueMicrotask(() => replace("#/wealth"));
  }, [gone]);
  if (!account) return null;

  const name = accountRowName(account);
  const series = balanceSeries(balances.rows, account, checks.linkedOn(account), {
    from: addDays(today, -SPARK_DAYS),
    to: today,
    checkedOn: checks.checkedAt(account).slice(0, 10),
  });
  const write = (userName: string | null, ifNamed?: string | null) =>
    save(id, { userName }, ifNamed).then(
      () => {
        history.retry();
        return true;
      },
      () => {
        toast.refuse(NOT_SAVED_TRY_AGAIN);
        return false;
      },
    );
  const rename = (draft: string) => {
    const userName = renamedTo(draft, name);
    const before = account.userName ?? null;
    if (userName === undefined || userName === before) return;
    void write(userName).then((saved) => {
      if (saved) toast.show("Renamed", { label: "Undo", run: () => void write(before, userName) });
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
          label: account.closedOn ? "Left when closed" : "Balance",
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
          {account.closedOn ? (
            <PropertyRow label="Closed">{shortDate(account.closedOn)}</PropertyRow>
          ) : account.rest ? (
            <>
              <PropertyRow label="Left of">{formatDollars(account.rest.ofCents)}</PropertyRow>
              <PropertyRow label="Since">{shortDate(account.rest.since)}</PropertyRow>
            </>
          ) : (
            <PropertyRow label="Updated">
              <AgeFigure account={account} checks={checks} />
            </PropertyRow>
          )}
          {whole ? (
            <PropertyRow label="Part of">
              <a href={accountHref(whole.id)}>{accountRowName(whole)}</a>
            </PropertyRow>
          ) : null}
        </div>
        {closableByHand(allAccounts, id) ? (
          <CloseImported
            account={account}
            accounts={allAccounts}
            onClosed={variant === "page" ? undefined : onClose}
          />
        ) : null}
        <div className="obj-lead">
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
          {account.type === "investment" && !account.closedOn ? (
            <>
              <HoldingList accountId={id} />
              {variant === "page" && !account.hidden ? <AccountReturns account={account} /> : null}
            </>
          ) : null}
        </div>
        {account.openedOn ? <SetBalance account={account} /> : null}
        <ObjectSection
          title="Transactions"
          aside={
            <a
              className="obj-all"
              href={buildHash("/spending/transactions", queryToParams({ accountIds }))}
              data-all-transactions
            >
              All transactions
            </a>
          }
        >
          <div className="obj-tx" data-account-transactions>
            {list.days}
            {loading ? <PlaceSkeleton height={LIST_HEIGHT} /> : null}
            {failed ? <ErrorText message="Could not load the transactions" /> : null}
          </div>
        </ObjectSection>
        <ObjectSection title="History">
          {parts.map((part) => (
            <p key={part.id} className="small">
              <span className="muted num">{shortDate(part.partOn ?? "")}</span>{" "}
              <a href={accountHref(part.id)}>
                {accountRowName(part)} now part of this, {formatDollars(part.partCents ?? 0)}
              </a>
            </p>
          ))}
          {parts.length && !history.batches?.length ? null : (
            <HistoryList
              batches={history.batches}
              nameOf={history.nameOf}
              busyId={history.busyId}
              status={history.status}
              onRetry={history.retry}
              onUndo={history.undo}
            />
          )}
        </ObjectSection>
      </ObjectLayout>
      {list.drawer}
    </>
  );
};
