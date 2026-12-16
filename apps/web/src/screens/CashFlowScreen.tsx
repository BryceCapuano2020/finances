import {
  type CashFlowViews,
  cashFlowViews,
  categoryActivity,
  periodContains,
} from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { SankeyChart } from "../charts/SankeyChart.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { usePeriod } from "../hooks/usePeriod.ts";
import { type FlowNode, flowShown, incomeActivity, upcomingBills } from "../lib/cashflow.ts";
import { type FlowState, loadFlowState, saveFlowState } from "../lib/cashflowState.ts";
import { formatDollars, formatNet, signed, viewOptions } from "../lib/format.ts";
import { brandTransactions, coreSnapshot } from "../lib/merchant.ts";
import { budgetMonth, periodLabel } from "../lib/periodView.ts";
import { avgLabel as avgLabelOf, sliderMaxDollars, visibleFlow } from "../lib/sankeyView.ts";
import { CategoryPanel } from "./cashflow/CategoryPanel.tsx";
import { FlowTable } from "./cashflow/FlowTable.tsx";
import { TxDrawer } from "./cashflow/TxDrawer.tsx";
import { Strip, StripFigure } from "./dashboard/Strip.tsx";

const omit = (plan: Record<string, number>, id: string | undefined) =>
  Object.fromEntries(Object.entries(plan).filter(([k]) => k !== id));

const focusNode = (id: string) =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[data-flow-id="${CSS.escape(id)}"]`)?.focus(),
  );

const CashFlow = ({ stateKey }: { stateKey: string }) => {
  const { snapshot, today } = useData();
  const { savePlanned } = useBudgetEditors();
  const [period] = usePeriod();
  const [state, setState] = useState(() => loadFlowState(stateKey));
  const [applied, setApplied] = useState(false);
  const [openTx, setOpenTx] = useState<string | null>(null);
  const focusPanel = useRef(false);
  useEffect(() => saveFlowState(stateKey, state), [stateKey, state]);
  const patch = (next: Partial<FlowState>) => setState((prev) => ({ ...prev, ...next }));
  const { compare, table, selected, sort, plan } = state;

  const canProject = periodContains(period, today) && today < period.end;
  const isProjected = state.projected && canProject;
  const views = (draft: Record<string, number>): CashFlowViews =>
    cashFlowViews(coreSnapshot(snapshot), period.start, period.end, today, {
      ...viewOptions(),
      plan: draft,
    });
  const all = views(plan);
  const mode = isProjected ? all.projected : all.soFar;
  const base = Object.keys(plan).length > 0 ? views({}) : all;
  const baseMode = isProjected ? base.projected : base.soFar;
  const flow = { nodes: mode.nodes, links: mode.links };
  const figures = flowShown(mode);
  const { headline } = mode;
  const landed = headline.ratePercent !== null;
  const avgLabel = avgLabelOf(period.kind);
  const empty = flow.nodes.length === 0;
  const groupIds = flow.nodes.filter((n) => n.kind === "group").map((n) => n.id);
  const opened = new Set(state.all ? groupIds : state.opened);
  const allOpen = state.all && groupIds.length > 0;
  const shown = visibleFlow(mode.chart, opened);
  const shownDirect = visibleFlow(mode.chartDirect, opened);
  const picked = baseMode.nodes.find((n) => n.id === selected);
  const onScreen = picked !== undefined && shown.nodes.some((n) => n.id === picked.id);
  const categoryId = picked?.categoryId;

  const onNode = (node: FlowNode) => {
    if (node.kind === "group") {
      const closing = opened.has(node.id);
      patch({
        all: false,
        opened: closing ? [...opened].filter((x) => x !== node.id) : [...opened, node.id],
        ...(closing && picked?.parent === node.id ? { selected: null } : {}),
      });
      return;
    }
    focusPanel.current = true;
    setApplied(false);
    patch({ selected: selected === node.id ? null : node.id });
  };
  const escapeClose = useRef<() => void>(() => undefined);
  const close = () => {
    const id = selected;
    focusPanel.current = false;
    patch({ selected: null, plan: omit(plan, categoryId) });
    if (id) focusNode(id);
  };
  escapeClose.current = onScreen ? close : () => undefined;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        document.querySelector("[role=dialog], [data-tx-editor]")
      )
        return;
      escapeClose.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const rows = !picked
    ? []
    : picked.kind === "income"
      ? incomeActivity(snapshot, picked.id, period.start, period.end)
      : categoryId
        ? brandTransactions(
            categoryActivity(coreSnapshot(snapshot), categoryId, period.start, period.end),
          )
        : [];
  const upcoming =
    isProjected && picked?.kind === "category" && categoryId
      ? upcomingBills(snapshot, categoryId, today, period.end)
      : [];
  const planned = picked?.kind === "category" && categoryId !== undefined;

  return (
    <>
      <Strip
        lead={
          <>
            <div className="label">Saved</div>
            <div className="hero-line">
              <h2
                className={`hero-number num ${landed ? (headline.savedCents >= 0 ? "pos" : "neg") : "muted"}`}
              >
                {landed ? signed(headline.savedCents) : "-"}
              </h2>
            </div>
          </>
        }
      >
        <StripFigure label="Income" value={formatDollars(headline.incomeCents)} />
        <StripFigure label="Spent" value={formatNet(headline.spentCents)} />
        <StripFigure
          label="Saving rate"
          value={headline.ratePercent === null ? "-" : `${headline.ratePercent}%`}
        />
      </Strip>
      <section className="flow" aria-label="Income to categories">
        <div className="flow-bar">
          <h2>Income to categories</h2>
          <fieldset className="segmented" aria-label="Level" disabled={empty}>
            <button
              type="button"
              className={groupIds.length > 0 && opened.size === 0 ? "on" : ""}
              aria-pressed={opened.size === 0}
              onClick={() => patch({ all: false, opened: [] })}
            >
              Groups
            </button>
            <button
              type="button"
              className={allOpen ? "on" : ""}
              aria-pressed={allOpen}
              onClick={() => patch({ all: true, opened: [] })}
            >
              Categories
            </button>
          </fieldset>
          <fieldset className="segmented" aria-label="View" disabled={empty}>
            <button
              type="button"
              className={compare ? "on" : ""}
              aria-pressed={compare}
              onClick={() => patch({ compare: !compare })}
            >
              Compare to {avgLabel.toLowerCase()}
            </button>
            <button
              type="button"
              className={table ? "on" : ""}
              aria-pressed={table}
              onClick={() => patch({ table: !table })}
            >
              Table
            </button>
          </fieldset>
          {Object.keys(plan).length > 0 ? <span className="flow-plan-tag">Plan</span> : null}
          {canProject ? (
            <fieldset className="segmented" aria-label="Projection">
              <button
                type="button"
                className={isProjected ? "" : "on"}
                aria-pressed={!isProjected}
                onClick={() => patch({ projected: false })}
              >
                So far
              </button>
              <button
                type="button"
                className={isProjected ? "on" : ""}
                aria-pressed={isProjected}
                onClick={() => patch({ projected: true })}
              >
                Projected
              </button>
            </fieldset>
          ) : null}
          {!isProjected && mode.expectedIncomeCents > 0 ? (
            <span className="flow-legend">
              <span className="flow-hatch" aria-hidden="true" />
              <span className="label">Expected</span>
              <span className="num">{formatDollars(mode.expectedIncomeCents)}</span>
            </span>
          ) : null}
        </div>
        <div className="flow-stage">
          <div className="flow-chart">
            {table ? (
              <FlowTable
                nodes={shown.nodes}
                figures={figures}
                avgLabel={avgLabel}
                projected={isProjected}
                selectedId={picked?.id ?? null}
                onNode={onNode}
              />
            ) : (
              <SankeyChart
                nodes={shown.nodes}
                links={shown.links}
                direct={shownDirect}
                figures={figures}
                projected={isProjected}
                avgLabel={avgLabel}
                compare={compare}
                selectedId={onScreen ? (picked?.id ?? null) : null}
                onNode={onNode}
              />
            )}
          </div>
          {picked && onScreen ? (
            <CategoryPanel
              key={picked.id}
              name={picked.label}
              figure={picked.kind === "income" ? "Received" : "Net"}
              period={`${periodLabel(period)}${isProjected ? ", projected" : ""}`}
              amountCents={picked.kind === "netIn" ? -picked.valueCents : picked.valueCents}
              avgLabel={avgLabel}
              avgCents={picked.avgCents}
              usualCents={picked.usualCents}
              rows={rows}
              upcoming={upcoming}
              sort={sort}
              focusOnMount={focusPanel.current}
              onSort={(next) => patch({ sort: next })}
              onOpenTx={setOpenTx}
              onClose={close}
              plan={
                planned && categoryId
                  ? {
                      planCents: plan[categoryId] ?? picked.valueCents,
                      savedCents: headline.savedCents,
                      maxDollars: sliderMaxDollars(picked.usualCents, picked.valueCents),
                      canApply: period.kind === "month" && picked.kind === "category",
                      applied,
                      onPlan: (cents) => {
                        setApplied(false);
                        patch({ plan: { ...plan, [categoryId]: cents } });
                      },
                      onReset: () => patch({ plan: omit(plan, categoryId) }),
                      onApply: () => {
                        setApplied(true);
                        void savePlanned(
                          budgetMonth(period),
                          categoryId,
                          plan[categoryId] ?? picked.valueCents,
                        );
                      },
                    }
                  : null
              }
            />
          ) : null}
        </div>
      </section>
      {openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null}
    </>
  );
};

export const CashFlowSection = () => {
  const [period] = usePeriod();
  const key = `${period.kind}${period.start}`;
  return <CashFlow key={key} stateKey={key} />;
};

export const CashFlowScreen = () => {
  const [period] = usePeriod();
  return (
    <>
      <PageHead title={`Cash flow ${periodLabel(period)}`} />
      <CashFlowSection />
    </>
  );
};
