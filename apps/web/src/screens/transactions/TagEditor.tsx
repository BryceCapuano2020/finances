import type { Tag } from "@finances/core";
import { useState } from "react";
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

  const add = async () => {
    const name = text.trim().replace(/^#/, "");
    if (!name) return;
    const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const tag = existing ?? (await onCreate(name));
    if (!current.includes(tag.id)) await onSet([...current, tag.id]);
    setText("");
  };

  return (
    <div className="tag-editor">
      <div className="label small">Tags</div>
      <div className="tag-list">
        {current.map((id) => (
          <span key={id} className="tag-item">
            #{byId.get(id)?.name ?? id}
            <button
              type="button"
              aria-label={`Remove tag ${byId.get(id)?.name ?? id}`}
              onClick={() => onSet(current.filter((t) => t !== id))}
            >
              x
            </button>
          </span>
        ))}
      </div>
      <input
        aria-label="Add tag"
        list="tag-options"
        placeholder="Add a tag and press Enter"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
      <datalist id="tag-options">
        {tags.map((t) => (
          <option key={t.id} value={t.name} />
        ))}
      </datalist>
    </div>
  );
};
