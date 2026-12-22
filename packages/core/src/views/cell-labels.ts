import type { Category } from "../domain.ts";

const repeated = <T>(all: T[], value: T): boolean => all.indexOf(value) !== all.lastIndexOf(value);

export const cellLabels = (categories: Category[]): Map<string, string> => {
  const expense = categories.filter((c) => c.kind === "expense");
  const names = expense.map((c) => c.name);
  const grouped = expense.map((c) =>
    repeated(names, c.name) ? `${c.name} in ${c.group}` : c.name,
  );
  return new Map(
    expense.map((c, i) => {
      const label = grouped[i] as string;
      const nth = grouped.slice(0, i + 1).filter((other) => other === label).length;
      return [c.id, repeated(grouped, label) ? `${label} ${nth}` : label];
    }),
  );
};
