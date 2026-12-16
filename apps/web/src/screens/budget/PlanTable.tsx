import type { ReactNode } from "react";

export const PlanTable = ({
  label,
  heads,
  editing,
  wide = false,
  children,
}: {
  label: string;
  heads: [string, string, string, string];
  editing: boolean;
  wide?: boolean;
  children: ReactNode;
}) => (
  <table className={`plan-table ${wide ? "has-roll" : ""}`} aria-label={label}>
    <thead>
      <tr className={`plan-row plan-head ${editing ? "editing" : ""}`}>
        <th scope="col">{heads[0]}</th>
        <th scope="col">
          <span className="sr">Progress</span>
        </th>
        <th scope="col" className="r">
          {heads[1]}
        </th>
        <th scope="col" className="r">
          {heads[2]}
        </th>
        <th scope="col" className="r">
          {heads[3]}
        </th>
        <th scope="col">
          <span className="sr">On</span>
        </th>
      </tr>
    </thead>
    <tbody>{children}</tbody>
  </table>
);
