import type { Category } from "@finances/core";

export const categoryRef = (c: Category | undefined) =>
  c ? { id: c.id, name: c.name, group: c.group, kind: c.kind } : null;
