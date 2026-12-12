import type { Category } from "@finances/core";
import { useState } from "react";
import { patchJson, postJson } from "../api.ts";
import { ErrorText } from "../components/ErrorText.tsx";
import { Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { saveCategory } from "../lib/edits.ts";
import { kindLabel, variabilityLabel } from "../lib/labels.ts";
import { CategoryForm } from "./categories/CategoryForm.tsx";

const blank = (): Category => ({
  id: `local-${Date.now()}`,
  name: "",
  group: "",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});

export const Categories = () => {
  const { snapshot, editSnapshot, refresh } = useData();
  const [editing, setEditing] = useState<Category | null>(null);
  const [error, run] = useAction({ exclusive: true });
  const creating = editing !== null && !snapshot.categories.some((c) => c.id === editing.id);
  const groups = [...new Set(snapshot.categories.map((c) => c.group))];

  const save = async (category: Category) => {
    const { id, ...body } = category;
    const ok = await run(async () => {
      await editSnapshot(
        (s) => saveCategory(s, category),
        () =>
          creating ? postJson("/api/categories", body) : patchJson(`/api/categories/${id}`, body),
      );
      if (creating) await refresh();
    });
    if (ok) setEditing(null);
  };

  return (
    <>
      <PageHead title="Categories">
        <button type="button" className="btn primary" onClick={() => setEditing(blank())}>
          Add category
        </button>
      </PageHead>
      <ErrorText message={error} />
      {editing ? (
        <CategoryForm
          key={editing.id}
          initial={editing}
          groups={groups}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      <Card title="All categories" flush>
        <Scroll>
          <table className="t categories-grid">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Group</th>
                <th scope="col">Type</th>
                <th scope="col">Budget type</th>
                <th scope="col">Rollover</th>
                <th scope="col">
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {snapshot.categories.map((c) => (
                <tr key={c.id} className={c.disabled ? "muted" : ""}>
                  <th scope="row">{c.name}</th>
                  <td className="group">{c.group}</td>
                  <td className="kind">{kindLabel(c.kind)}</td>
                  <td className="var">{variabilityLabel(c.variability)}</td>
                  <td className="roll">{c.rollover ? "Rollover" : ""}</td>
                  <td className="r edit">
                    <button type="button" className="btn ghost" onClick={() => setEditing(c)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      </Card>
    </>
  );
};
