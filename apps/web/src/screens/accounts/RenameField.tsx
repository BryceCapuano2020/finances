import { MAX_ACCOUNT_NAME } from "@finances/core";
import { useState } from "react";

export { renamedTo } from "@finances/views/account-edits";

export const RenameField = ({
  value,
  label,
  onSave,
  onCancel,
}: {
  value: string;
  label: string;
  onSave: (name: string, byKey: boolean) => void;
  onCancel: () => void;
}) => {
  const [draft, setDraft] = useState(value);
  return (
    <input
      className="cell-input account-name-input"
      aria-label={label}
      value={draft}
      maxLength={MAX_ACCOUNT_NAME}
      ref={(el) => el?.focus()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onSave(draft, false)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onSave(draft, true);
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    />
  );
};
