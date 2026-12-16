import { normalizeTagName, type Tag, tagNameProblem } from "@finances/core";
import { X } from "lucide-react";
import { useState } from "react";
import { useEditors } from "../../hooks/useEditors.ts";

export const RuleTags = ({
  tags,
  value,
  onChange,
}: {
  tags: Tag[];
  value: string[];
  onChange: (ids: string[]) => void;
}) => {
  const { createTag } = useEditors();
  const [text, setText] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const add = async () => {
    const name = normalizeTagName(text);
    if (!name) return;
    const problem = tagNameProblem(name);
    if (problem) {
      setRefused(problem);
      return;
    }
    const tag =
      tags.find((t) => t.name.toLowerCase() === name.toLowerCase()) ?? (await createTag(name));
    if (!value.includes(tag.id)) onChange([...value, tag.id]);
    setText("");
  };
  return (
    <div className="rule-tags">
      {tags
        .filter((t) => value.includes(t.id))
        .map((t) => (
          <span className="chip accent rule-tag-on" key={t.id}>
            {t.name}
            <button
              type="button"
              aria-label={`Remove tag ${t.name}`}
              onClick={() => onChange(value.filter((id) => id !== t.id))}
            >
              <X size={12} strokeWidth={2} />
            </button>
          </span>
        ))}
      {tags
        .filter((t) => !value.includes(t.id))
        .map((t) => (
          <button
            key={t.id}
            type="button"
            className="chip rule-tag-off"
            aria-label={`Tag ${t.name}`}
            onClick={() => onChange([...value, t.id])}
          >
            {t.name}
          </button>
        ))}
      <input
        className="rule-tag-new"
        aria-label="New tag"
        placeholder="New tag"
        value={text}
        aria-invalid={refused !== null}
        onChange={(e) => {
          setText(e.target.value);
          setRefused(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          add();
        }}
      />
      {refused ? (
        <span className="tag-error" role="alert">
          {refused}
        </span>
      ) : null}
    </div>
  );
};
