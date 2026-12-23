import { useState } from "react";

export const useDraft = (saved: string, id: string) => {
  const [draft, setDraft] = useState(saved);
  const [seen, setSeen] = useState({ id, saved });
  if (seen.id !== id || seen.saved !== saved) {
    setSeen({ id, saved });
    if (seen.id !== id || draft === seen.saved) setDraft(saved);
  }
  return [draft, setDraft] as const;
};
