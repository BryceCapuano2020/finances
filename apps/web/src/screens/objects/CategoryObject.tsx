import {
  categoryActivity,
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  type IsoMonth,
  type MerchantSpend,
  monthEnd,
  monthOf,
  neverPostedIds,
} from "@finances/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type BarDatum, MonthBars } from "../../charts/MonthBars.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useActivity } from "../../hooks/useActivity.ts";
import { useBudgetEditors } from "../../hooks/useBudgetEditors.ts";
import { useCategoryEdits } from "../../hooks/useCategoryEdits.ts";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { breakdownHref, dayShown } from "../../lib/countedList.ts";
import { monthLabel } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { groupByDay } from "../../lib/groupByDay.ts";
import { categoryHref, objectPath, panelKey } from "../../lib/hashRoute.ts";
import { heroChip } from "../../lib/hero.ts";
import { brandTransactions, coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { mergedInto } from "../../lib/mergedCategories.ts";
import { merchantLogos } from "../../lib/objectData.ts";
import { overLabel } from "../../lib/planView.ts";
import { reviewIdsOf } from "../../lib/reviewCount.ts";
import { readLocation, replace, setParams, useLocation } from "../../router.ts";
import { PlanCell } from "../budget/PlanCell.tsx";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { mergeTargets } from "../categories/model.ts";
import { DayGroup, NO_IDS } from "../transactions/DayGroup.tsx";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";
import { CategoryDelete } from "./CategoryDelete.tsx";
import { CategoryEdit } from "./CategoryEdit.tsx";
import { CategoryMissing } from "./CategoryMissing.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const NO_NETS: ReadonlyMap<string, null> = new Map();

const barOf = (m: { month: IsoMonth; cents: number }): BarDatum => ({
  key: m.month,
  label: `${monthLabel(m.month)} ${formatNet(m.cents)}`,
  long: monthLabel(m.month).slice(0, 3),
  short: monthLabel(m.month).slice(0, 1),
  cents: m.cents,
});

const Merchants = ({
  title,
  rows,
  logos,
  variant,
}: {
  title: string;
  rows: MerchantSpend[];
  logos: Map<string, string>;
  variant: ObjectProps["variant"];
}) => {
  const open = useOpenObject();
  if (rows.length === 0) return null;
  return (
    <ObjectSection title={title}>
      <ul className="obj-rows">
        {rows.map((r) => (
          <li key={r.id}>
            <a
              className="obj-row"
              href={`#${objectPath({ kind: "merchant", id: r.id })}`}
              data-merchant-link={r.id}
              onClick={(e) => {
                if (variant === "page") return;
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                open({ kind: "merchant", id: r.id });
              }}
            >
              <MerchantLogo name={r.name} url={logos.get(r.id)} />
              <span className="obj-row-main">{r.name}</span>
              <span className="num">{formatDollars(r.cents)}</span>
            </a>
          </li>
        ))}
      </ul>
    </ObjectSection>
  );
};

export const CategoryObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, today, patchTransaction } = useData();
  const toast = useToast();
  const editors = useBudgetEditors();
  const asked = useLocation().params.get("month");
  const current = monthOf(today);
  const category = snapshot.categories.find((c) => c.id === id);
  const core = useMemo(() => coreSnapshot(snapshot), [snapshot]);
  const months = useMemo(() => categoryMonthly(core, id, current), [core, id, current]);
  const [picked, setPicked] = useState<string | null>(null);
  const [scrubbed, setScrubbed] = useState<string | null>(null);
  const [openTx, setOpenTx] = useState<string | null>(null);
  const [step, setStep] = useState<"edit" | "delete" | null>(null);
  const categoryEdits = useCategoryEdits();
  const target = useMemo(() => ({ kind: "category" as const, id }), [id]);
  const history = useActivity(null, target);

  const month = [picked, asked].find((m) => m && months.some((x) => x.month === m)) ?? current;
  const pace = useMemo(() => categoryPace(core, id, month, today), [core, id, month, today]);
  const avgMonthCents = pace.avgMonthCents;
  const top = useMemo(() => categoryTopMerchants(core, id, month), [core, id, month]);
  const logos = useMemo(
    () => merchantLogos(snapshot.transactions, id),
    [snapshot.transactions, id],
  );
  const rows = useMemo(
    () =>
      brandTransactions(categoryActivity(core, id, `${month}-01`, monthEnd(month))).sort((a, b) =>
        b.date.localeCompare(a.date),
      ),
    [core, id, month],
  );
  const shown = useMemo(() => dayShown(snapshot, rows), [snapshot, rows]);
  const groups = useMemo(() => groupByDay(rows), [rows]);
  const names = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c])),
    [snapshot.categories],
  );
  const tagNames = useMemo(
    () => new Map((snapshot.tags ?? []).map((t) => [t.id, t.name])),
    [snapshot.tags],
  );
  const toggleReviewed = useCallback(
    (t: Transaction) => {
      void patchTransaction(t.id, { reviewed: !t.reviewed });
      if (!t.reviewed)
        toast.show("Marked reviewed", {
          label: "Undo",
          run: () => patchTransaction(t.id, { reviewed: false }),
        });
    },
    [patchTransaction, toast],
  );
  const noPick = useCallback(() => {}, []);
  const into = category ? undefined : mergedInto(id);
  const intoExists = into !== undefined && snapshot.categories.some((c) => c.id === into);
  useEffect(() => {
    if (!intoExists || !into) return;
    queueMicrotask(() => {
      if (variant === "page") replace(categoryHref(into));
      else {
        const next = new URLSearchParams(readLocation().params);
        next.set(panelKey({ kind: "category" }), into);
        setParams(next, "replace");
      }
    });
  }, [intoExists, into, variant]);

  if (!category) return <CategoryMissing variant={variant} onClose={onClose} />;

  const canDelete = mergeTargets(category, snapshot.categories).length > 0;
  const remove = (intoId: string) => {
    setStep(null);
    onClose();
    categoryEdits.merge(category, intoId, "Deleted");
  };

  const bars = months.map(barOf);
  const hovered = bars.find((b) => b.key === scrubbed);
  const chip =
    pace.against === "plan" ? (
      pace.gapCents > 0 ? (
        <span className="chip neg">{overLabel(pace.gapCents)}</span>
      ) : null
    ) : pace.against === "avg" ? (
      (() => {
        const c = heroChip(pace.gapCents, pace.avgToDateCents);
        return c ? <CompareChip chip={c} versus="avg to date" /> : null;
      })()
    ) : null;
  const savePlan = (cents: number) =>
    editors
      .savePlanned(month, id, cents)
      .then(() => {
        history.retry();
        return true;
      })
      .catch(() => {
        toast.show("Could not save the plan");
        return false;
      });

  return (
    <>
      <ObjectLayout
        variant={variant}
        target={target}
        label={`${category.name} details`}
        icon={<CategoryIcon name={category.name} group={category.group} size={22} />}
        name={category.name}
        figure={{
          label: month === current ? "Spent this month" : `Spent ${monthLabel(month)}`,
          cents: pace.spentCents,
          net: true,
          chip,
        }}
        scrub={
          hovered ? { label: hovered.label.replace(/ \+?\$.*$/, ""), cents: hovered.cents } : null
        }
        onClose={onClose}
        onEdit={() => setStep("edit")}
        {...(canDelete && step !== "delete" ? { onDelete: () => setStep("delete") } : {})}
      >
        <div className="obj-props">
          <PropertyRow label="Plan" mark={<span className="obj-swatch plan" aria-hidden="true" />}>
            <PlanCell
              name={category.name}
              cents={pace.plannedCents}
              readOnly={month < current}
              onSave={savePlan}
            />
          </PropertyRow>
          <PropertyRow
            label="Average month"
            mark={<span className="obj-swatch avg" aria-hidden="true" />}
          >
            <span className="num">{formatDollars(avgMonthCents)}</span>
          </PropertyRow>
        </div>
        <div className="obj-chart-wrap">
          <div className="obj-chart-head">
            <span className="label">Last 12 months</span>
          </div>
          <MonthBars
            bars={bars}
            avgCents={avgMonthCents}
            planCents={pace.plannedCents}
            selected={month}
            current={current}
            onPick={setPicked}
            onScrub={setScrubbed}
            tip={false}
            tapReadout
          />
        </div>
        <Merchants
          title={`Top merchants ${monthLabel(month)}`}
          rows={top.month.length > 1 ? top.month : []}
          logos={logos}
          variant={variant}
        />
        <Merchants
          title="Top merchants 12 months"
          rows={top.year}
          logos={logos}
          variant={variant}
        />
        <ObjectSection
          title="Transactions"
          aside={
            <a className="obj-all" href={breakdownHref(month, id)} data-all-transactions>
              All transactions
            </a>
          }
        >
          <div className="obj-tx" data-category-transactions>
            {groups.length === 0 ? <span className="muted small">None this month</span> : null}
            {groups.map((g) => (
              <DayGroup
                key={g.date}
                group={g}
                spendCents={g.items.length > 1 ? (shown.totals.get(g.date) ?? 0) : 0}
                shown={shown.rows}
                partial={shown.partial}
                names={names}
                tagNames={tagNames}
                nets={NO_NETS}
                transfers={NO_IDS}
                neverPosted={neverPostedIds(coreSnapshot(snapshot))}
                reviewIds={reviewIdsOf(snapshot)}
                categories={snapshot.categories}
                selectedId={openTx}
                leaving={NO_IDS}
                pickerId={null}
                onSelect={setOpenTx}
                onToggleReviewed={toggleReviewed}
                onPick={noPick}
                onClosePicker={noPick}
              />
            ))}
          </div>
        </ObjectSection>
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
        {step === "delete" ? (
          <CategoryDelete
            category={category}
            categories={snapshot.categories}
            onDelete={remove}
            onCancel={() => setStep(null)}
          />
        ) : null}
      </ObjectLayout>
      {step === "edit" ? <CategoryEdit category={category} onDone={() => setStep(null)} /> : null}
      {openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null}
    </>
  );
};
