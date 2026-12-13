import { formatDollars, formatNet, formatSigned } from "@finances/core";
import type { FlowNode } from "../../lib/cashflow.ts";
import { changeCents, shownFigures, tableOrder } from "../../lib/sankeyView.ts";

const opens = (n: FlowNode) => n.kind !== "saved" && n.kind !== "fromSavings";

const amount = (n: FlowNode, cents: number) =>
  n.kind === "netIn"
    ? formatNet(-cents)
    : n.kind === "saved"
      ? formatSigned(cents)
      : formatNet(cents);

export const FlowTable = ({
  nodes,
  selectedId,
  onNode,
}: {
  nodes: FlowNode[];
  selectedId: string | null;
  onNode(node: FlowNode): void;
}) => {
  const shown = shownFigures(nodes);
  return (
    <div className="scroll" data-scroll-x>
      <table className="flow-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Net</th>
            <th scope="col">Avg month</th>
            <th scope="col">Avg by today</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {tableOrder(nodes).map((n) => {
            const figures = shown.get(n.id);
            const value = figures?.valueCents ?? n.valueCents;
            const usual = figures?.usualCents ?? null;
            const avg = figures?.avgCents ?? null;
            const change = changeCents(n);
            const name = n.kind === "netIn" ? `${n.label} net in` : n.label;
            return (
              <tr key={n.id} className={n.col === 3 ? "child" : ""}>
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
                <td>{change === null ? "-" : formatSigned(change)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
