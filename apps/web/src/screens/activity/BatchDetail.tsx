import type { ChangeBatch, NameOf } from "@finances/core";
import { useState } from "react";
import { PREVIEW_ROWS, rowView } from "../../lib/activity.ts";

export const BatchDetail = ({ batch, nameOf }: { batch: ChangeBatch; nameOf: NameOf }) => {
  const [all, setAll] = useState(false);
  const shown = all ? batch.rows : batch.rows.slice(0, PREVIEW_ROWS);
  const hidden = batch.rows.length - shown.length;
  return (
    <div className="act-detail">
      <table className="act-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Item</th>
            <th>Field</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row, i) => {
            const view = rowView(row, nameOf, i);
            return (
              <tr key={view.key}>
                <td>{view.date}</td>
                <td>{view.item}</td>
                <td>{view.field}</td>
                <td>{view.before}</td>
                <td>{view.after}</td>
              </tr>
            );
          })}
          {hidden > 0 ? (
            <tr>
              <td colSpan={5}>
                <button type="button" className="act-more" onClick={() => setAll(true)}>
                  {hidden} more
                </button>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
};
