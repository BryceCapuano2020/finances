import type { Category } from "@finances/core";
import { Check } from "lucide-react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Chip } from "../../components/Chip.tsx";
import { Scroll } from "../../components/ui.tsx";
import { kindLabel, variabilityLabel } from "../../lib/labels.ts";

export const CategoryTable = ({
  categories,
  counts,
  selectedId,
  onOpen,
}: {
  categories: Category[];
  counts: Map<string, number>;
  selectedId: string | null;
  onOpen: (category: Category) => void;
}) => (
  <Scroll>
    <table className="t categories-grid">
      <colgroup>
        <col className="c-name" />
        <col className="c-group" />
        <col className="c-kind" />
        <col className="c-var" />
        <col className="c-roll" />
        <col className="c-count" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Group</th>
          <th scope="col">Type</th>
          <th scope="col">Budget type</th>
          <th scope="col">Rollover</th>
          <th scope="col" className="r">
            Transactions
          </th>
        </tr>
      </thead>
      <tbody>
        {categories.map((c) => (
          <tr
            key={c.id}
            className={`${c.disabled ? "muted " : ""}${c.id === selectedId ? "on" : ""}`.trim()}
          >
            <th scope="row">
              <span className="cat-name">
                <CategoryIcon name={c.name} group={c.group} size={16} />
                <button
                  type="button"
                  className="cat-open"
                  data-category={c.id}
                  title={c.name}
                  onClick={() => onOpen(c)}
                >
                  {c.name}
                </button>
                {c.disabled ? <Chip>Hidden</Chip> : null}
              </span>
            </th>
            <td className="group">{c.group}</td>
            <td className="kind">{kindLabel(c.kind)}</td>
            <td className="var">{c.kind === "expense" ? variabilityLabel(c.variability) : ""}</td>
            <td className="roll">
              {c.rollover ? (
                <Check size={16} strokeWidth={1.75} role="img" aria-label="Rollover" />
              ) : null}
            </td>
            <td className="r num count">{counts.get(c.id) ?? 0}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </Scroll>
);
