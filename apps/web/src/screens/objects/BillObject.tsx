import { BILL_PAYMENTS, billView, monthOf, parentId, subscriptionCosts } from "@finances/core";
import { Check, Clock, EyeOff } from "lucide-react";
import { useCallback, useMemo } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { Empty, PropertyRow } from "../../components/object/PropertyRow.tsx";
import { PlaceSkeleton } from "../../components/Skeleton.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useBudgetEditors } from "../../hooks/useBudgetEditors.ts";
import { useEditors } from "../../hooks/useEditors.ts";
import { useListedRows } from "../../hooks/useListedRows.ts";
import { useTransactionHref } from "../../hooks/useTransactionHref.ts";
import { NOT_SAVED_TRY_AGAIN, PER_YEAR, PLAN_NOT_SAVED } from "../../lib/copy.ts";
import { shortDate, shortDay } from "../../lib/dates.ts";
import { formatDollars, viewOptions } from "../../lib/format.ts";
import { categoryHref, transactionsHref } from "../../lib/hashRoute.ts";
import { coreSnapshot, type Snapshot } from "../../lib/merchant.ts";
import { useLocation } from "../../router.ts";
import { PlanCell } from "../budget/PlanCell.tsx";
import { CategoryMissing } from "./CategoryMissing.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const LIST_HEIGHT = 120;

const MISSING = { title: "Bill not found", href: "#/budget", room: "Budget" };

const STATUS = {
  paid: { label: "Paid", icon: Check },
  late: { label: "Late", icon: Clock },
  upcoming: { label: "Upcoming", icon: Clock },
  cleared: { label: "Unpaid", icon: Clock },
};

export const BillObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, today } = useData();
  const toast = useToast();
  const editors = useBudgetEditors();
  const { setBill } = useEditors();
  const transactionHref = useTransactionHref();
  const current = monthOf(today);
  const month = useLocation().params.get("month") ?? current;
  const target = useMemo(() => ({ kind: "bill" as const, id }), [id]);
  const bill = useMemo(
    () => billView(coreSnapshot(snapshot), month, today, id, viewOptions()),
    [snapshot, month, today, id],
  );
  const viewOf = useCallback(
    (from: Snapshot) => billView(coreSnapshot(from), month, today, id, viewOptions()),
    [month, today, id],
  );
  const listed = useCallback(
    (from: Snapshot) => {
      const ids = new Set(viewOf(from)?.payments.map((p) => p.id));
      return from.transactions.filter((t) => ids.has(t.id));
    },
    [viewOf],
  );
  const older = !!snapshot.older?.starts?.length;
  const { read, loading, failed } = useListedRows(listed, older, BILL_PAYMENTS);
  const payments = useMemo(() => viewOf(read)?.payments ?? [], [viewOf, read]);
  const loaded = new Set(snapshot.transactions.map((t) => t.id));
  const costs = useMemo(
    () => subscriptionCosts(coreSnapshot(snapshot), today, viewOptions()),
    [snapshot, today],
  );
  if (!bill) return <CategoryMissing variant={variant} onClose={onClose} what={MISSING} />;
  const category = snapshot.categories.find((c) => c.id === bill.categoryId);
  const status = STATUS[bill.cleared ? "cleared" : bill.status];
  const StatusIcon = status.icon;
  const yearly = bill.streamIds.flatMap((entryId) => {
    const cents = costs.rows.get(entryId);
    return cents === undefined ? [] : [[entryId, cents] as const];
  });

  const notABill = () => {
    onClose();
    setBill({ billId: id }, false).then(
      () =>
        toast.show(`${bill.name} is not a bill`, {
          label: "Undo",
          run: () => setBill({ billId: id }, true),
        }),
      () => toast.refuse(NOT_SAVED_TRY_AGAIN),
    );
  };

  return (
    <ObjectLayout
      variant={variant}
      target={target}
      label={`${bill.name} bill`}
      icon={
        <CategoryIcon name={category?.name ?? bill.name} group={category?.group ?? ""} size={22} />
      }
      name={bill.name}
      figure={{ label: bill.status === "paid" ? "Paid" : "Expected", cents: bill.shownCents }}
      onClose={onClose}
    >
      <div className="obj-props">
        <PropertyRow label="Merchant">{bill.payee}</PropertyRow>
        <PropertyRow label="Due">
          <span className="num">{shortDate(bill.dueDate)}</span>
        </PropertyRow>
        <PropertyRow label="Status">
          <span className={`bill-state ${bill.status}`} data-bill-status={bill.status}>
            <StatusIcon size={14} strokeWidth={2} aria-hidden="true" />
            {status.label}
          </span>
        </PropertyRow>
        {bill.marked ? null : (
          <PropertyRow label="Plan">
            <PlanCell
              name={bill.name}
              cents={bill.editPlanCents}
              readOnly={month < current}
              onSave={(cents) => {
                editors
                  .savePlanned(month, bill.categoryId, cents)
                  .catch(() => toast.refuse(PLAN_NOT_SAVED));
              }}
            />
          </PropertyRow>
        )}
        {yearly.map(([entryId, cents]) => (
          <PropertyRow
            key={entryId}
            label={
              yearly.length > 1
                ? (snapshot.schedule?.find((e) => e.id === entryId)?.name ?? bill.name)
                : PER_YEAR
            }
          >
            {yearly.length > 1 ? <span className="muted small">{PER_YEAR}</span> : null}
            <span className="num" data-yearly>
              {formatDollars(cents)}
            </span>
          </PropertyRow>
        ))}
        {category ? (
          <PropertyRow label="Category">
            {variant === "page" ? (
              <a
                href={`${categoryHref(category.id)}?month=${month}`}
                data-open-category={category.id}
              >
                {category.name}
              </a>
            ) : (
              <CategoryLink id={category.id} month={month}>
                {category.name}
              </CategoryLink>
            )}
          </PropertyRow>
        ) : null}
      </div>
      <ObjectSection title="Last payments">
        {payments.length > 0 ? (
          <ul className="obj-rows">
            {payments.map((p) => (
              <li key={p.id}>
                <a
                  className="obj-row"
                  href={
                    loaded.has(parentId(p.id))
                      ? transactionHref(p.id)
                      : transactionsHref(parentId(p.id), p.date)
                  }
                  data-bill-payment={p.id}
                >
                  <span className="obj-row-main">{shortDay(p.date, today)}</span>
                  <span className="num">{formatDollars(p.shownCents)}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : loading || failed ? null : (
          <Empty />
        )}
        {loading ? <PlaceSkeleton height={LIST_HEIGHT} /> : null}
        {failed ? <ErrorText message="Could not load the transactions" /> : null}
      </ObjectSection>
      {bill.streamIds.length > 0 ? (
        <button type="button" className="btn ghost obj-delete" data-not-bill onClick={notABill}>
          <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
          Not a bill
        </button>
      ) : null}
    </ObjectLayout>
  );
};
