import type { Category } from "@finances/core";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../components/Button.tsx";
import { Drawer } from "../components/Drawer.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useCategoryEdits } from "../hooks/useCategoryEdits.ts";
import { useEditorParam } from "../hooks/useEditorParam.ts";
import { navigate } from "../router.ts";
import { CategoryForm } from "./categories/CategoryForm.tsx";
import { CategoryTable } from "./categories/CategoryTable.tsx";
import { countTransactions, isDirty, sortCategories } from "./categories/model.ts";

const NEW = "new";

const drafts = new Map<string, Category>();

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
  const { snapshot } = useData();
  const edits = useCategoryEdits();
  const toast = useToast();
  const { editing, edit, leave } = useEditorParam("category");
  const fresh = useRef(blank());
  const [, rerender] = useState(0);
  const [error, run] = useAction({ exclusive: true });
  const opener = useRef<HTMLElement | null>(null);
  const pendingMerge = useRef<(() => void) | null>(null);
  const saved = snapshot.categories.find((c) => c.id === editing) ?? null;
  const creating = editing === NEW;
  const draft = editing ? (drafts.get(editing) ?? (creating ? fresh.current : saved)) : null;
  const sorted = useMemo(() => sortCategories(snapshot.categories), [snapshot.categories]);
  const counts = useMemo(() => countTransactions(snapshot.transactions), [snapshot.transactions]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      leaveRef.current();
      pendingMerge.current?.();
    };
  }, []);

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
    drafts.set(editing, next);
    rerender((n) => n + 1);
  };

  const leaveRef = useRef(() => {});
  const abandon = () => {
    if (!draft || !editing) return;
    drafts.delete(editing);
    if (!isDirty(saved ?? { ...blank(), id: draft.id }, draft)) return;
    const kept = draft;
    const key = editing;
    toast.show(`Discarded changes to ${saved?.name ?? "new category"}`, {
      label: "Undo",
      run: () => {
        drafts.set(key, kept);
        if (mounted.current) choose(key);
        else navigate(`#/settings/categories?category=${encodeURIComponent(key)}`);
      },
    });
  };
  leaveRef.current = abandon;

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
    const ok = await run(() => edits.save(draft, creating));
    if (ok) {
      drafts.delete(editing ?? "");
      choose(null);
      restoreFocus();
    }
  };

  const merge = (intoId: string) => {
    if (!draft) return;
    const from = draft;
    drafts.delete(editing ?? "");
    choose(null);
    focusRow(intoId);
    pendingMerge.current = edits.merge(from, intoId);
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
            title={error ? saved?.name : undefined}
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
