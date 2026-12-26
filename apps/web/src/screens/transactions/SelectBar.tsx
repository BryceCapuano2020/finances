import {
  type Category,
  editMovesOlderTotals,
  movedCopy,
  normalizeTagName,
  type Tag,
  tagNameProblem,
} from "@finances/core";
import { useEffect, useState } from "react";
import { errorMessage, patchJson, postJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { type BulkChange, bulkEdits } from "../../lib/bulkEdit.ts";
import { announceBankRows, announceListEdits, type ListEdit } from "../../lib/listEdits.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { tagOptions } from "../../lib/tagSuggestions.ts";
import { patchRow } from "../../lib/transactionPatch.ts";
import { action } from "../../telemetry/action.ts";
import { CategoryPicker } from "./CategoryPicker.tsx";
import { Picker } from "./Picker.tsx";

const tagChoices = (tags: Tag[], text: string) =>
  normalizeTagName(text)
    ? tagOptions(tags, [], text).map((o) =>
        o.kind === "tag"
          ? { id: o.id, name: `#${o.name}`, tag: o.name, create: false }
          : { id: "create", name: `Create #${o.name}`, tag: o.name, create: true },
      )
    : tags.map((t) => ({ id: t.id, name: `#${t.name}`, tag: t.name, create: false }));

const useKeyboardHeight = () => {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const read = () => setHeight(Math.max(0, window.innerHeight - view.height - view.offsetTop));
    read();
    view.addEventListener("resize", read);
    view.addEventListener("scroll", read);
    return () => {
      view.removeEventListener("resize", read);
      view.removeEventListener("scroll", read);
    };
  }, []);
  return height;
};

export const SelectBar = ({
  rows,
  every,
  busy,
  categories,
  tags,
  onAll,
  onNone,
  onDone,
}: {
  rows: Transaction[];
  every: number | null;
  busy: boolean;
  categories: Category[];
  tags: Tag[];
  onAll: () => void;
  onNone: () => void;
  onDone: () => void;
}) => {
  const { demo, editSnapshot, refresh } = useData();
  const { createTag } = useEditors();
  const toast = useToast();
  const [open, setOpen] = useState<"category" | "tag" | null>(null);
  const [saving, setSaving] = useState(false);
  const keyboard = useKeyboardHeight();
  // A tag waits here until the list has caught up, so it writes only the rows still shown.
  const [waiting, setWaiting] = useState<{ tagId: string; tag: string } | null>(null);

  const typing = keyboard > 0 && open !== null;
  useEffect(() => {
    if (typing) document.querySelector(".tx-block.picked")?.scrollIntoView({ block: "start" });
  }, [typing]);

  const paint = (edits: ListEdit[], send: () => Promise<unknown>) => {
    const byId = new Map(edits.map((e) => [e.id, e.patch]));
    const done = editSnapshot(
      (s) => ({
        ...s,
        transactions: s.transactions.map((t) => {
          const patch = byId.get(t.id);
          return patch ? patchRow(t, patch) : t;
        }),
      }),
      send,
      (s) => edits.some((e) => editMovesOlderTotals(s, e.id, e.patch)),
    );
    announceListEdits(edits);
    return done;
  };

  const run = (
    rows: Transaction[],
    change: BulkChange,
    message: (changed: number, skipped: number) => string,
  ) => {
    setOpen(null);
    setSaving(true);
    const { body, forward, back } = bulkEdits(rows, change);
    let changeId: string | null = null;
    let skipped = rows.length - forward.length;
    paint(forward, async () => {
      if (demo) return;
      const sent = await patchJson<{ changeId: string | null; skipped?: unknown[] }>(
        "/api/transactions",
        body,
      );
      changeId = sent.changeId;
      skipped = sent.skipped?.length ?? 0;
    })
      .then(
        () => {
          const undo = async () => {
            await paint(back, async () => {
              if (!changeId) return;
              const undone = await postJson<{ skipped?: unknown[] }>(
                `/api/changes/${changeId}/undo`,
              );
              const left = undone.skipped?.length;
              if (left) toast.refuse(`Not undone for ${left}, changed since`);
            }).catch((e) => toast.refuse(errorMessage(e)));
            if (demo) return;
            await refresh();
            announceBankRows();
          };
          toast.show(message(rows.length, skipped), { label: "Undo", run: undo });
        },
        (e) => {
          announceListEdits(back);
          toast.refuse(errorMessage(e));
        },
      )
      .finally(() => setSaving(false));
  };

  const pickTag = async ({ id, tag, create }: ReturnType<typeof tagChoices>[number]) => {
    const problem = create ? tagNameProblem(tag) : null;
    if (problem) return toast.refuse(problem);
    setOpen(null);
    setSaving(true);
    const tagId = create ? (await createTag(tag).catch(() => null))?.id : id;
    if (tagId) return setWaiting({ tagId, tag });
    setSaving(false);
    toast.refuse("That did not save. Try again.");
  };

  useEffect(() => {
    if (!waiting || busy) return;
    const { tagId, tag } = waiting;
    setWaiting(null);
    if (rows.length) run(rows, { tagId }, (n) => `Tagged ${n} #${tag}`);
    else setSaving(false);
  });

  const none = rows.length === 0;
  const off = none || busy || saving;
  const toggle = (which: "category" | "tag") => setOpen(open === which ? null : which);

  return (
    <div
      className="select-bar"
      role="toolbar"
      aria-label="Selected transactions"
      style={keyboard ? { bottom: keyboard + 8 } : undefined}
    >
      {open && !off ? (
        <div className="select-pop">
          {open === "category" ? (
            <CategoryPicker
              categories={categories}
              onPick={(c) =>
                run(rows, { categoryId: c.id }, (n, skipped) =>
                  skipped ? movedCopy(n, skipped) : `Moved ${n} to ${c.name}`,
                )
              }
              onClose={() => setOpen(null)}
            />
          ) : (
            <Picker
              dialog="Pick a tag"
              field="Tag"
              list="Tags"
              optionsFor={(text) => tagChoices(tags, text)}
              onPick={pickTag}
              onClose={() => setOpen(null)}
            />
          )}
        </div>
      ) : null}
      <span className="select-count num" role="status">
        {rows.length} selected
      </span>
      {every === null ? null : (
        <button type="button" className="btn ghost" onClick={rows.length < every ? onAll : onNone}>
          {rows.length < every ? `Select all ${every}` : "Select none"}
        </button>
      )}
      <div className="select-actions">
        <button
          type="button"
          className="btn ghost"
          disabled={off}
          aria-expanded={open === "category"}
          onClick={() => toggle("category")}
        >
          Category
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={off}
          aria-expanded={open === "tag"}
          onClick={() => toggle("tag")}
        >
          Tag
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={off}
          {...action("transactions.mark-reviewed")}
          onClick={() => run(rows, { reviewed: true }, (n) => `Marked ${n} reviewed`)}
        >
          Reviewed
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
};
