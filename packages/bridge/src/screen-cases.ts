/// <reference types="vite/client" />
import type { Case } from "./case.ts";

const files = import.meta.glob<{ cases: Case[] }>("./cases/*.ts", { eager: true });

export const screenCases = Object.entries(files).flatMap(([path, { cases }]) => {
  const screen = path.slice("./cases/".length, -".ts".length);
  const seen = new Map<string, number>();
  return cases.map(({ name, args }) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return { id: `${screen}/${name}-${n}`, name, args };
  });
});
