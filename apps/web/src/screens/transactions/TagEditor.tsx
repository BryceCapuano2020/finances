import { type Tag, tagNameProblem } from "@finances/core";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Reveal } from "../../components/Reveal.tsx";
import { useToastAfterSave } from "../../hooks/useToastAfterSave.ts";
import { NOT_SAVED_TRY_AGAIN } from "../../lib/copy.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { type TagOption, tagOptions } from "../../lib/tagSuggestions.ts";

const Marked = ({ name, text }: { name: string; text: string }) => {
  const at = name.toLowerCase().indexOf(text.trim().toLowerCase());
  if (!text.trim() || at < 0) return <>{name}</>;
  const end = at + text.trim().length;
  return (
    <>
      {name.slice(0, at)}
      <mark>{name.slice(at, end)}</mark>
      {name.slice(end)}
    </>
  );
};

export const TagEditor = ({
  tx,
  tags,
  onSet,
  onCreate,
}: {
  tx: Transaction;
  tags: Tag[];
  onSet: (txId: string, tagIds: string[]) => Promise<void>;
  onCreate: (name: string) => Promise<Tag>;
}) => {
  const announce = useToastAfterSave();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const current = tx.tagIds ?? [];
  const byId = new Map(tags.map((t) => [t.id, t]));
  const options = tagOptions(tags, current, text);
  const list = useRef<HTMLDivElement>(null);
  const shown = options.length;
  useEffect(() => {
    if (shown) list.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  const index = Math.min(active, Math.max(0, options.length - 1));

  const change = (next: string[], message: string) => {
    const before = current;
    const txId = tx.id;
    announce(
      () => onSet(txId, next),
      message,
      { label: "Undo", run: () => onSet(txId, before) },
      () => setRefused(NOT_SAVED_TRY_AGAIN),
    );
  };

  const pick = async (option: TagOption | undefined) => {
    if (!option) return;
    const problem = option.kind === "create" ? tagNameProblem(option.name) : null;
    if (problem) {
      setRefused(problem);
      return;
    }
    const tag =
      option.kind === "tag" ? { id: option.id, name: option.name } : await onCreate(option.name);
    setText("");
    setActive(0);
    change([...current, tag.id], `Tagged #${tag.name}`);
  };

  const remove = (id: string) =>
    change(
      current.filter((t) => t !== id),
      `Removed #${byId.get(id)?.name ?? id}`,
    );

  const listId = `tag-options-${tx.id}`;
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
                onClick={() => remove(id)}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      </Reveal>
      <input
        role="combobox"
        aria-label="Add tag"
        aria-invalid={refused !== null}
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={options.length ? `${listId}-${index}` : undefined}
        placeholder="Tag"
        value={text}
        onChange={(e) => {
          setText(e.target.value.replace(/^#+/, ""));
          setActive(0);
          setRefused(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && options.length) {
            e.stopPropagation();
            setText("");
          } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            pick(options[index]);
          } else if (e.key === "ArrowDown" && options.length) {
            e.preventDefault();
            setActive(Math.min(options.length - 1, index + 1));
          } else if (e.key === "ArrowUp" && options.length) {
            e.preventDefault();
            setActive(Math.max(0, index - 1));
          }
        }}
      />
      {options.length ? (
        <div
          ref={list}
          id={listId}
          className="tag-options"
          role="listbox"
          aria-label="Tag suggestions"
        >
          {options.map((o, i) => (
            <button
              type="button"
              tabIndex={-1}
              key={o.kind === "tag" ? o.id : "create"}
              id={`${listId}-${i}`}
              role="option"
              aria-label={o.kind === "create" ? `Create #${o.name}` : `#${o.name}`}
              aria-selected={i === index}
              className={i === index ? "on" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {o.kind === "create" ? (
                `Create #${o.name}`
              ) : (
                <>
                  #<Marked name={o.name} text={text} />
                </>
              )}
            </button>
          ))}
        </div>
      ) : null}
      {refused ? (
        <span className="tag-error" role="alert">
          {refused}
        </span>
      ) : null}
    </div>
  );
};
