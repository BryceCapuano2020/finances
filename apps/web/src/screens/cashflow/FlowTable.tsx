import { formatDollars, formatSigned } from "@finances/core";
import type { FlowNode } from "../../lib/cashflow.ts";

const shown = (n: FlowNode) => n.kind !== "hub";

const change = (n: FlowNode) =>
  n.usualCents === null ? "-" : formatSigned(n.valueCents - n.usualCents);

export const FlowTable = ({ nodes }: { nodes: FlowNode[] }) => (
  <div className="scroll" data-scroll-x>
    <table className="flow-table">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Net</th>
          <th scope="col">Avg month</th>
          <th scope="col">Change</th>
        </tr>
      </thead>
      <tbody>
        {nodes.filter(shown).map((n) => (
          <tr key={n.id} className={n.col === 3 ? "child" : ""}>
            <th scope="row">{n.kind === "netIn" ? `${n.label} net in` : n.label}</th>
            <td>{formatDollars(n.valueCents)}</td>
            <td>{n.usualCents === null ? "-" : formatDollars(n.usualCents)}</td>
            <td>{change(n)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
