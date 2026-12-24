import type { Category } from "@finances/core";

const norm = (text: string) => text.trim().toLowerCase();

export const sortCategories = (categories: Category[]): Category[] =>
  [...categories].sort(
    (a, b) =>
      norm(a.group).localeCompare(norm(b.group)) || norm(a.name).localeCompare(norm(b.name)),
  );
