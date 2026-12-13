import { categoryActivity, formatDollars, formatPercent, periodContains } from "@finances/core";
import { useState } from "react";
import { SankeyChart } from "../charts/SankeyChart.tsx";
import { Button } from "../components/Button.tsx";
import { Card, PageHead, Stat } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useBudgetEditors } from "../hooks/useBudgetEditors.ts";
import { usePeriod } from "../hooks/usePeriod.ts";
import { cashFlowView, type FlowNode } from "../lib/cashflow.ts";
import { signed } from "../lib/format.ts";
import { brandTransactions, coreSnapshot } from "../lib/merchant.ts";
import { budgetMonth, periodLabel } from "../lib/periodView.ts";
import { type Level, visibleFlow } from "../lib/sankeyView.ts";
import { CategoryPanel } from "./cashflow/CategoryPanel.tsx";
import { FlowTable } from "./cashflow/FlowTable.tsx";

const categoryOf = (nodes: FlowNode[], categoryId: string | null): FlowNode | undefined =>
  nodes.find((n) => n.categoryId === categoryId && (n.kind === "category" || n.kind === "netIn"));

const netOf = (node: FlowNode | undefined): number =>
  node ? (node.kind === "netIn" ? -node.valueCents : node.valueCents) : 0;

const CashFlow = () => {
  const { snapshot, today } = useData();
  const { savePlanned } = useBudgetEditors();
  const [period] = usePeriod();
  const [projected, setProjected] = useState(false);
  const [level, setLevel] = useState<Level>("groups");
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [compare, setCompare] = useState(false);
  const [table, setTable] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [plan, setPlan] = useState<Record<string, number>>({});
  const [applied, setApplied] = useState(false);

  const canProject = periodContains(period, today) && today < period.end;
  const isProjected = projected && canProject;
  const choices = { projected: isProjected, plan };

  const view = cashFlowView(snapshot, period.start, period.end, today, choices);
  const planned = selected !== null && plan[selected] !== undefined;
  const base = planned
    ? cashFlowView(snapshot, period.start, period.end, today, { projected: isProjected, plan: {} })
    : view;
  const { flow, incomeLanded, savingsRate } = view;
  const shown = visibleFlow(flow, level, opened);
  const picked = categoryOf(base.flow.nodes, selected);
  const category = snapshot.categories.find((c) => c.id === selected);
  const baseNet = netOf(picked);

  const onNode = (node: FlowNode) => {
    if (node.kind === "group") {
      setLevel("groups");
      setOpened((prev) => {
        const next = new Set(prev);
        if (!next.delete(node.id)) next.add(node.id);
        return next;
      });
    } else if (node.categoryId) {
      setSelected((prev) => (prev === node.categoryId ? null : (node.categoryId ?? null)));
      setApplied(false);
    }
  };
  const setPlanFor = (id: string, cents: number) => {
    setPlan((prev) => ({ ...prev, [id]: cents }));
    setApplied(false);
  };
  const clearPlanFor = (id: string) =>
    setPlan((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)));
  const names = flow.nodes.filter((n) => n.kind === "group" && opened.has(n.id));

  return (
    <>
      <section className="tiles" aria-label="Cash flow figures">
        <Stat label="Income" value={formatDollars(flow.incomeCents)} />
        <Stat label="Spent" value={formatDollars(flow.expenseCents)} />
        <Stat
          label="Saved"
          value={incomeLanded ? signed(flow.netCents) : "-"}
          tone={incomeLanded ? (flow.netCents >= 0 ? "pos" : "neg") : "muted"}
        />
        <Stat label="Saving rate" value={savingsRate === null ? "-" : formatPercent(savingsRate)} />
      </section>
      <Card title="Income to categories">
        <div className="flow-bar">
          {canProject ? (
            <fieldset className="segmented" aria-label="Period">
              <button
                type="button"
                className={isProjected ? "" : "on"}
                aria-pressed={!isProjected}
                onClick={() => setProjected(false)}
              >
                So far
              </button>
              <button
                type="button"
                className={isProjected ? "on" : ""}
                aria-pressed={isProjected}
                onClick={() => setProjected(true)}
              >
                Projected
              </button>
            </fieldset>
          ) : null}
          <fieldset className="segmented" aria-label="Level">
            <button
              type="button"
              className={level === "groups" ? "on" : ""}
              aria-pressed={level === "groups"}
              onClick={() => setLevel("groups")}
            >
              Groups
            </button>
            <button
              type="button"
              className={level === "categories" ? "on" : ""}
              aria-pressed={level === "categories"}
              onClick={() => {
                setLevel("categories");
                setOpened(new Set());
              }}
            >
              Categories
            </button>
          </fieldset>
          <Button aria-pressed={compare} onClick={() => setCompare(!compare)}>
            Compare to avg month
          </Button>
          <Button aria-pressed={table} onClick={() => setTable(!table)}>
            Table
          </Button>
        </div>
        {opened.size > 0 ? (
          <nav className="flow-crumbs" aria-label="Open groups">
            <button type="button" onClick={() => setOpened(new Set())}>
              All groups
            </button>
            {names.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-label={`Close ${g.label}`}
                onClick={() => onNode(g)}
              >
                {g.label}
              </button>
            ))}
          </nav>
        ) : null}
        <div className={selected ? "flow-stage open" : "flow-stage"}>
          <div className="flow-chart">
            {table ? (
              <FlowTable
                nodes={flow.nodes.filter(
                  (n) => n.col < 3 || level === "categories" || opened.has(n.parent ?? ""),
                )}
              />
            ) : (
              <SankeyChart
                nodes={shown.nodes}
                links={shown.links}
                incomeCents={flow.incomeCents}
                compare={compare}
                selectedId={picked?.id ?? null}
                onNode={onNode}
              />
            )}
          </div>
          {selected && category ? (
            <CategoryPanel
              key={selected}
              name={category.name}
              period={`${periodLabel(period)}${isProjected ? ", projected" : ""}`}
              netCents={baseNet}
              usualCents={picked?.usualCents ?? null}
              rows={brandTransactions(
                categoryActivity(coreSnapshot(snapshot), selected, period.start, period.end),
              )}
              planCents={plan[selected] ?? baseNet}
              savedCents={flow.incomeCents - flow.expenseCents}
              canApply={period.kind === "month" && category.kind === "expense"}
              applied={applied}
              onPlan={(cents) => setPlanFor(selected, cents)}
              onReset={() => clearPlanFor(selected)}
              onApply={() => {
                setApplied(true);
                void savePlanned(budgetMonth(period), selected, plan[selected] ?? baseNet);
              }}
              onClose={() => setSelected(null)}
            />
          ) : null}
        </div>
      </Card>
    </>
  );
};

export const CashFlowSection = () => {
  const [period] = usePeriod();
  return <CashFlow key={`${period.kind}${period.start}`} />;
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
