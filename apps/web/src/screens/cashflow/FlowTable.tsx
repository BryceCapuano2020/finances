import type { FlowNode, FlowShown } from "../../lib/cashflow.ts";
import { formatBalance, formatDollars, formatNet, formatSigned } from "../../lib/format.ts";
import { tableOrder } from "../../lib/sankeyView.ts";

const opens = (n: FlowNode) => n.kind !== "saved" && n.kind !== "fromSavings" && n.kind !== "spent";

const amount = (n: FlowNode, cents: number) =>
  n.kind === "netIn"
    ? formatNet(-cents)
    : n.kind === "saved"
      ? formatSigned(cents)
      : n.kind === "income"
        ? formatBalance(cents)
        : formatNet(cents);

export const FlowTable = ({
  nodes,
  figures,
  avgLabel,
  projected,
  selectedId,
  onNode,
}: {
  nodes: FlowNode[];
  figures: FlowShown;
  avgLabel: string;
  projected: boolean;
  selectedId: string | null;
  onNode(node: FlowNode): void;
}) => {
  const rows = tableOrder(nodes);
  const listed = new Set(rows.map((n) => n.id));
  return (
    <div className="scroll" data-scroll-x>
      <table className="flow-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Net</th>
            <th scope="col">{avgLabel}</th>
            <th scope="col">Avg by today</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => {
            const shown = figures.byId.get(n.id);
            const value = (projected ? shown?.valueCents : shown?.landedCents) ?? n.valueCents;
            const usual = shown?.usualCents ?? null;
            const avg = shown?.avgCents ?? null;
            const change = shown?.changeCents ?? null;
            const name = n.kind === "netIn" ? `${n.label} net in` : n.label;
            return (
              <tr key={n.id} className={n.col === 3 && listed.has(n.parent ?? "") ? "child" : ""}>
                <th scope="row">
                  {opens(n) ? (
                    <button
                      type="button"
                      className="flow-row-open"
                      data-flow-id={n.id}
                      aria-pressed={n.id === selectedId}
                      onClick={() => onNode(n)}
                    >
                      {name}
                    </button>
                  ) : (
                    name
                  )}
                </th>
                <td>{amount(n, value)}</td>
                <td>{avg === null ? "-" : formatDollars(avg)}</td>
                <td>{usual === null ? "-" : formatDollars(usual)}</td>
                <td data-cents={change ?? undefined}>
                  {change === null ? "-" : formatSigned(change)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
