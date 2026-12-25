import {
  type Direction,
  monthOf,
  paybackNet,
  personFigures,
  personRows,
  personStartKnown,
  personSummary,
} from "@finances/core";
import { useCallback, useMemo, useState } from "react";
import { type BarDatum, MonthBars } from "../../charts/MonthBars.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { PlaceSkeleton } from "../../components/Skeleton.tsx";
import { useData } from "../../data.tsx";
import { useListedRows } from "../../hooks/useListedRows.ts";
import { monthLabel } from "../../lib/dates.ts";
import { formatNet, shownFormat } from "../../lib/format.ts";
import { brandTransactions, coreSnapshot, type Snapshot } from "../../lib/merchant.ts";
import { personTarget } from "../../lib/objectData.ts";
import { transferIds } from "../../lib/paybacks.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";
import { NamedAbove } from "../transactions/TxTitle.tsx";
import type { ObjectProps } from "./ObjectView.tsx";
import { useTxList } from "./useTxList.tsx";

const WORD: Record<Direction, string> = { in: "In", out: "Out" };

const MORE = 10;
const LIST_HEIGHT = 120;

export const PersonObject = ({ id, variant, onClose }: ObjectProps) => {
  const { snapshot, today, allAccounts } = useData();
  const [wanted, setWanted] = useState(MORE);
  const listed = useCallback(
    (from: Snapshot) => brandTransactions(personRows(coreSnapshot(from), id)),
    [id],
  );
  const since = snapshot.older?.starts?.map((start) => start.date).sort()[0];
  const started = useCallback(
    (from: Snapshot) => personStartKnown(coreSnapshot(from), id, today),
    [id, today],
  );
  const {
    read,
    full,
    all: rows,
    more,
    loading,
    failed,
  } = useListedRows(listed, since, wanted, started);
  const summary = useMemo(() => personSummary(coreSnapshot(full), id, today), [full, id, today]);
  const [picked, setPicked] = useState<Direction | null>(null);
  const [scrubbed, setScrubbed] = useState<string | null>(null);
  const direction = picked ?? summary.leading;
  const signed = (cents: number) => (direction === "in" ? -cents : cents);
  const bars: BarDatum[] = summary.months.map((m) => {
    const cents = direction === "in" ? m.inCents : m.outCents;
    return {
      key: m.month,
      label: `${monthLabel(m.month)} ${formatNet(signed(cents))}`,
      long: monthLabel(m.month).slice(0, 3),
      short: monthLabel(m.month).slice(0, 1),
      cents,
    };
  });
  const average = direction === "in" ? summary.averageInCents : summary.averageOutCents;
  const both = summary.sides.length > 1;
  const single = both ? undefined : summary.sides[0];
  const figures = personFigures(summary, shownFormat().whole);
  const figure = single
    ? {
        label: `${WORD[single]} 12 months`,
        cents: single === "in" ? -figures.inCents : figures.outCents,
      }
    : { label: "Net 12 months", cents: figures.netCents };
  const empty = rows.length === 0 && !loading && !failed;
  const hovered = bars.find((b) => b.key === scrubbed);
  const nets = useMemo(() => {
    const byId = new Map(read.transactions.map((t) => [t.id, t]));
    return new Map(rows.map((t) => [t.id, paybackNet(t, read.paybackLinks ?? [], byId)]));
  }, [rows, read]);
  const transfers = useMemo(() => transferIds(read.transferPairs), [read.transferPairs]);
  const list = useTxList(rows, nets, transfers, rows, read);
  const latest = rows[0];
  const institution = allAccounts.find((a) => a.id === latest?.accountId)?.institution;
  const name = (latest && personTarget(latest, institution)?.id) ?? id;

  return (
    <>
      <ObjectLayout
        variant={variant}
        target={{ kind: "person", id }}
        label={`${name} details`}
        icon={<MerchantLogo name={name} url={undefined} />}
        name={name}
        figure={empty ? undefined : { ...figure, net: true }}
        scrub={hovered ? { label: monthLabel(hovered.key), cents: signed(hovered.cents) } : null}
        onClose={onClose}
      >
        {both || average !== null ? (
          <div className="obj-props">
            {both ? (
              <>
                <PropertyRow label="In 12 months">
                  <span className="num pos">{formatNet(-figures.inCents)}</span>
                </PropertyRow>
                <PropertyRow label="Out 12 months">
                  <span className="num">{formatNet(figures.outCents)}</span>
                </PropertyRow>
              </>
            ) : null}
            {average === null ? null : (
              <PropertyRow
                label="Average month"
                mark={<span className="obj-swatch avg" aria-hidden="true" />}
              >
                <span className={`num ${signed(average) < 0 ? "pos" : ""}`}>
                  {formatNet(signed(average))}
                </span>
              </PropertyRow>
            )}
          </div>
        ) : null}
        {empty ? null : (
          <div className="obj-chart-wrap">
            <div className="obj-chart-head">
              <span className="label">Last 12 months</span>
              {both ? (
                <span className="obj-toggle">
                  {summary.sides.map((side) => (
                    <button
                      key={side}
                      type="button"
                      className="btn ghost"
                      aria-pressed={direction === side}
                      onClick={() => setPicked(side)}
                    >
                      {WORD[side]}
                    </button>
                  ))}
                </span>
              ) : null}
            </div>
            <MonthBars
              key={direction}
              bars={bars}
              avgCents={average}
              current={monthOf(today)}
              onScrub={setScrubbed}
              tip={false}
            />
          </div>
        )}
        <ObjectSection title="Transactions">
          <div className="obj-tx" data-person-transactions>
            {empty ? <span className="muted small">None</span> : null}
            <NamedAbove value={true}>{list.days}</NamedAbove>
            {loading ? <PlaceSkeleton height={LIST_HEIGHT} /> : null}
          </div>
          {failed ? <ErrorText message="Could not load the transactions" /> : null}
          {more && !loading && !failed && rows.length >= wanted ? (
            <button
              type="button"
              className="btn ghost"
              onClick={() => setWanted(rows.length + MORE)}
            >
              Load older
            </button>
          ) : null}
        </ObjectSection>
      </ObjectLayout>
      {list.drawer}
    </>
  );
};
