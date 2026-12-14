import type { ChangeBatch, NameOf } from "@finances/core";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { PREVIEW_ROWS, rowView } from "../../lib/activity.ts";
import { Amount } from "./Amount.tsx";

export const BatchDetail = ({ batch, nameOf }: { batch: ChangeBatch; nameOf: NameOf }) => {
  const [all, setAll] = useState(false);
  const shown = all ? batch.rows : batch.rows.slice(0, PREVIEW_ROWS);
  const hidden = batch.rows.length - shown.length;
  const views = shown.map((row, i) => rowView(row, nameOf, i));
  return (
    <div className="act-detail">
      <table className="act-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Item</th>
            <th>Amount</th>
            <th>Field</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {views.map((view) => (
            <tr key={view.key}>
              <td>{view.date}</td>
              <td>{view.item}</td>
              <td>
                <Amount money={view.amount} />
              </td>
              <td>{view.field}</td>
              <td>{view.before}</td>
              <td>{view.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="act-stack">
        {views.map((view) => (
          <li key={view.key}>
            <span className="act-stack-head">
              <span>{view.item}</span>
              <span className="act-time">
                {view.date}
                {view.amount ? (
                  <>
                    {" "}
                    <Amount money={view.amount} />
                  </>
                ) : null}
              </span>
            </span>
            <span className="act-stack-change">
              <span>{view.field}</span>
              {view.before ? <span className="act-pill old">{view.before}</span> : null}
              {view.before && view.after ? (
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : null}
              {view.after ? <span className="act-pill">{view.after}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <button type="button" className="act-more" onClick={() => setAll(true)}>
          {hidden} more
        </button>
      ) : null}
    </div>
  );
};
