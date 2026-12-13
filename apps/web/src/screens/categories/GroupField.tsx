import { useId, useState } from "react";

export const GroupField = ({
  value,
  groups,
  maxLength,
  onChange,
}: {
  value: string;
  groups: string[];
  maxLength: number;
  onChange: (group: string) => void;
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const sorted = [...groups].sort((a, b) => a.localeCompare(b));
  const typed = value.trim().toLowerCase();
  const exact = groups.some((g) => g.toLowerCase() === typed);
  const suggestions = exact ? sorted : sorted.filter((g) => g.toLowerCase().includes(typed));
  const showing = open && suggestions.length > 0;
  return (
    <div className="field group-field">
      <label htmlFor={id}>Group</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={showing}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        value={value}
        maxLength={maxLength}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          const next = e.target.value.trim().toLowerCase();
          setOpen(!groups.some((g) => g.toLowerCase() === next));
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && showing) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {showing ? (
        <div
          id={`${id}-list`}
          className="menu-popover"
          role="listbox"
          aria-label="Suggested groups"
        >
          {suggestions.map((g) => (
            <button
              key={g}
              type="button"
              role="option"
              aria-selected={false}
              tabIndex={-1}
              className="menu-option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(g);
                setOpen(false);
              }}
            >
              {g}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
