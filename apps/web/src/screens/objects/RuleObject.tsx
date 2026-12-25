import { monthOf, paybackNet, ruleActivity } from "@finances/core";
import { Workflow } from "lucide-react";
import { useMemo, useState } from "react";
import { type BarDatum, MonthBars } from "../../charts/MonthBars.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useData } from "../../data.tsx";
import { monthLabel } from "../../lib/dates.ts";
import { categoryHref, ruleEditHref } from "../../lib/hashRoute.ts";
import { brandTransactions, coreSnapshot } from "../../lib/merchant.ts";
import { transferIds } from "../../lib/paybacks.ts";
import { matchesLabel, thenView, whenView } from "../../lib/ruleView.ts";
import { navigate } from "../../router.ts";
import { useRuleActions } from "../rules/useRuleActions.ts";
import { GrowSentinel } from "../transactions/GrowSentinel.tsx";
import type { ObjectProps } from "./ObjectView.tsx";
import { useTxList } from "./useTxList.tsx";

const PAGE = 50;

export const RuleObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, today } = useData();
  const activity = useMemo(
    () => ruleActivity(coreSnapshot(snapshot), id, today),
    [snapshot, id, today],
  );
  const all = useMemo(() => brandTransactions(activity.rows), [activity]);
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => all.slice(0, limit), [all, limit]);
  const nets = useMemo(() => {
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
    return new Map(rows.map((t) => [t.id, paybackNet(t, snapshot.paybackLinks ?? [], byId)]));
  }, [rows, snapshot]);
  const transfers = useMemo(() => transferIds(snapshot.transferPairs), [snapshot.transferPairs]);
  const list = useTxList(rows, nets, transfers, all);
  const { removeOne } = useRuleActions();
  const [scrubbed, setScrubbed] = useState<string | null>(null);
  const rule = snapshot.rules.find((r) => r.id === id);
  const target = { kind: "rule" as const, id };
  const icon = <Workflow size={22} strokeWidth={1.75} aria-hidden="true" />;

  if (!rule)
    return (
      <ObjectLayout
        variant={variant}
        target={target}
        label="Rule not found"
        icon={icon}
        name="Rule not found"
        figure={{ label: "Matches", cents: 0, format: String }}
        onClose={onClose}
      />
    );

  const when = whenView(rule, snapshot.accounts);
  const then = thenView(rule, snapshot.categories, snapshot.tags ?? []);
  const category = snapshot.categories.find((c) => c.id === then.category?.id);
  const condition = [when.lead, when.main].filter(Boolean).join(" ");
  const name = condition.charAt(0).toUpperCase() + condition.slice(1);
  const bars: BarDatum[] = activity.months.map((m) => ({
    key: m.month,
    label: `${monthLabel(m.month)} ${m.count}`,
    long: monthLabel(m.month).slice(0, 3),
    short: monthLabel(m.month).slice(0, 1),
    cents: m.count,
  }));
  const hovered = bars.find((b) => b.key === scrubbed);

  return (
    <>
      <ObjectLayout
        variant={variant}
        target={target}
        label={`${name} details`}
        icon={icon}
        name={name}
        figure={{ label: matchesLabel(activity.since), cents: all.length, format: String }}
        scrub={hovered ? { label: monthLabel(hovered.key), cents: hovered.cents } : null}
        onClose={onClose}
        onEdit={() => navigate(ruleEditHref(id))}
        onDelete={() => {
          removeOne(rule);
          navigate("#/settings/rules");
        }}
      >
        <div className="obj-props">
          {when.extras.length ? (
            <PropertyRow label="When">
              <span>
                {name}
                {when.extras.map((x) => (
                  <span className="muted" key={x}>
                    {" "}
                    and {x}
                  </span>
                ))}
              </span>
            </PropertyRow>
          ) : null}
          <PropertyRow label="Then">
            {category ? (
              <a className="pill" href={categoryHref(category.id)}>
                <CategoryIcon name={category.name} group={category.group} size={14} />
                {category.name}
              </a>
            ) : null}
            {then.notes.map((n) => (
              <span key={n}>{n}</span>
            ))}
            {then.none ? <span className="muted">No actions</span> : null}
          </PropertyRow>
          {activity.average === null || all.length === 0 ? null : (
            <PropertyRow
              label="Average month"
              mark={<span className="obj-swatch avg" aria-hidden="true" />}
            >
              <span className="num">{activity.average}</span>
            </PropertyRow>
          )}
        </div>
        {all.length === 0 ? null : (
          <div className="obj-chart-wrap">
            <div className="obj-chart-head">
              <span className="label">Last 12 months</span>
            </div>
            <MonthBars
              bars={bars}
              avgCents={activity.average}
              current={monthOf(today)}
              onScrub={setScrubbed}
              tip={false}
            />
          </div>
        )}
        <ObjectSection title="Transactions">
          <div className="obj-tx" data-rule-transactions>
            {all.length === 0 ? <span className="muted small">None</span> : null}
            {list.days}
            {rows.length < all.length ? (
              <GrowSentinel key={limit} onNear={() => setLimit(limit + PAGE)} />
            ) : null}
          </div>
        </ObjectSection>
      </ObjectLayout>
      {list.drawer}
    </>
  );
};
