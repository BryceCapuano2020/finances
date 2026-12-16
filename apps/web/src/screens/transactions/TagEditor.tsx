import { normalizeTagName, type Tag } from "@finances/core";
import { X } from "lucide-react";
import { useState } from "react";
import { Reveal } from "../../components/Reveal.tsx";
import type { Transaction } from "../../lib/merchant.ts";

export const TagEditor = ({
  tx,
  tags,
  onSet,
  onCreate,
}: {
  tx: Transaction;
  tags: Tag[];
  onSet: (tagIds: string[]) => Promise<void>;
  onCreate: (name: string) => Promise<Tag>;
}) => {
  const [text, setText] = useState("");
  const current = tx.tagIds ?? [];
  const byId = new Map(tags.map((t) => [t.id, t]));
  const name = normalizeTagName(text);

  const add = async () => {
    if (!name) return;
    const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const tag = existing ?? (await onCreate(name));
    if (!current.includes(tag.id)) await onSet([...current, tag.id]);
    setText("");
  };

  return (
    <div className="tag-editor">
      <div className="label small">Tags</div>
      <Reveal open={current.length > 0}>
        <div className="tag-list">
          {current.map((id) => (
            <span key={id} className="tag-item">
              #{byId.get(id)?.name ?? id}
              <button
                type="button"
                aria-label={`Remove tag ${byId.get(id)?.name ?? id}`}
                onClick={() => onSet(current.filter((t) => t !== id))}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      </Reveal>
      <input
        aria-label="Add tag"
        placeholder="Tag"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/^#+/, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
    </div>
  );
};
