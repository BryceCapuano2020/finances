import type { Category } from "@finances/core";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { patchJson, postJson } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { Drawer } from "../components/Drawer.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useEditorParam } from "../hooks/useEditorParam.ts";
import { delayedCommit } from "../lib/delayedCommit.ts";
import { saveCategory } from "../lib/edits.ts";
import { forgetMerge, recordMerge } from "../lib/mergedCategories.ts";
import { CategoryForm } from "./categories/CategoryForm.tsx";
import { CategoryTable } from "./categories/CategoryTable.tsx";
import { mergeCategoryInto } from "./categories/merge.ts";
import {
  countTransactions,
  fitKind,
  isDirty,
  settleDraft,
  sortCategories,
} from "./categories/model.ts";

const NEW = "new";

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
  const { snapshot, editSnapshot, refresh, demo } = useData();
  const toast = useToast();
  const { editing, edit, leave } = useEditorParam("category");
  const drafts = useRef(new Map<string, Category>());
  const fresh = useRef(blank());
  const [, rerender] = useState(0);
  const [error, run] = useAction({ exclusive: true });
  const opener = useRef<HTMLElement | null>(null);
  const pendingMerge = useRef<(() => void) | null>(null);
  const saved = snapshot.categories.find((c) => c.id === editing) ?? null;
  const creating = editing === NEW;
  const draft = editing
    ? (drafts.current.get(editing) ?? (creating ? fresh.current : saved))
    : null;
  const sorted = useMemo(() => sortCategories(snapshot.categories), [snapshot.categories]);
  const counts = useMemo(() => countTransactions(snapshot.transactions), [snapshot.transactions]);

  useEffect(() => () => pendingMerge.current?.(), []);

  const restoreFocus = () =>
    requestAnimationFrame(() => {
      if (opener.current?.isConnected) opener.current.focus();
    });

  const focusRow = (id: string) =>
    requestAnimationFrame(() =>
      (
        document.querySelector<HTMLElement>(`[data-category="${CSS.escape(id)}"]`) ??
        document.querySelector<HTMLElement>("main .btn.primary")
      )?.focus(),
    );

  const choose = (id: string | null) => (id ? edit(id) : leave());

  const setDraft = (next: Category) => {
    if (!editing) return;
    drafts.current.set(editing, next);
    rerender((n) => n + 1);
  };

  const abandon = () => {
    if (!draft || !editing) return;
    drafts.current.delete(editing);
    if (!isDirty(saved ?? { ...blank(), id: draft.id }, draft)) return;
    const kept = draft;
    const key = editing;
    toast.show(`Discarded changes to ${saved?.name ?? "new category"}`, {
      label: "Undo",
      run: () => {
        drafts.current.set(key, kept);
        choose(key);
      },
    });
  };

  const open = (next: Category | null) => {
    if (editing && draft?.id !== next?.id) abandon();
    opener.current = document.activeElement as HTMLElement | null;
    if (next === null) {
      fresh.current = blank();
      choose(NEW);
      return;
    }
    choose(next.id);
  };

  const close = () => {
    abandon();
    choose(null);
    restoreFocus();
  };

  const save = async () => {
    if (!draft) return;
    const category = settleDraft(fitKind(draft), snapshot.categories);
    const { id, ...body } = category;
    const ok = await run(async () => {
      await editSnapshot(
        (s) => saveCategory(s, category),
        () =>
          creating ? postJson("/api/categories", body) : patchJson(`/api/categories/${id}`, body),
      );
      if (creating) await refresh();
    });
    if (ok) {
      if (saved) undoSave(saved, category.name);
      drafts.current.delete(editing ?? "");
      choose(null);
      restoreFocus();
    }
  };

  const undoSave = (before: Category, name: string) => {
    const { id, ...body } = before;
    toast.show(`Saved ${name}`, {
      label: "Undo",
      run: () =>
        run(() =>
          editSnapshot(
            (s) => saveCategory(s, before),
            () => patchJson(`/api/categories/${id}`, body),
          ),
        ),
    });
  };

  const merge = (intoId: string) => {
    if (!draft) return;
    const from = draft;
    const into = snapshot.categories.find((c) => c.id === intoId);
    if (!into) return;
    const before = snapshot;
    drafts.current.delete(editing ?? "");
    choose(null);
    focusRow(intoId);
    recordMerge(from.id, intoId);
    editSnapshot(
      (s) => mergeCategoryInto(s, from.id, intoId),
      () => Promise.resolve(),
    );
    const pending = delayedCommit(() => {
      if (!demo) postJson(`/api/categories/${from.id}/merge`, { intoId }).catch(() => refresh());
    });
    const id = toast.show(`Merged ${from.name} into ${into.name}`, {
      label: "Undo",
      onExpire: pending.settle,
      run: () => {
        pending.cancel();
        forgetMerge(from.id);
        editSnapshot(
          () => before,
          () => Promise.resolve(),
        );
      },
    });
    pendingMerge.current = () => toast.dismiss(id);
  };

  return (
    <>
      <PageHead stable title="Categories">
        <Button variant="primary" onClick={() => open(null)}>
          <Plus size={16} strokeWidth={1.75} />
          Add category
        </Button>
      </PageHead>
      <ErrorText message={error} />
      <section className="card" aria-label="Categories">
        <div className="card-body flush">
          <CategoryTable
            categories={sorted}
            counts={counts}
            selectedId={draft?.id ?? null}
            onOpen={open}
          />
        </div>
      </section>
      {draft ? (
        <Drawer
          label={creating ? "New category" : `Edit ${saved?.name ?? draft.name}`}
          onClose={close}
        >
          <CategoryForm
            key={draft.id}
            draft={draft}
            categories={snapshot.categories}
            isNew={creating}
            onChange={setDraft}
            onSave={save}
            onCancel={close}
            onMerge={merge}
          />
        </Drawer>
      ) : null}
    </>
  );
};
