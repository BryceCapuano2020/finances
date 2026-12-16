import type { RowMatches } from "./types.ts";

export type LinkFigureKey = "sure" | "likely" | "onlyIngot" | "onlyBank" | "added";

export interface LinkFigure {
  key: LinkFigureKey;
  count: number;
}

export const linkFigures = (matches: RowMatches | null, ownRowCount: number): LinkFigure[] => {
  const all: LinkFigure[] = matches
    ? [
        { key: "sure", count: matches.sure.length },
        { key: "likely", count: matches.likely.length },
        { key: "onlyIngot", count: matches.unmatched_monarch.length },
        { key: "onlyBank", count: matches.unmatched_plaid.length },
        { key: "added", count: matches.history.length },
      ]
    : [{ key: "added", count: ownRowCount }];
  return all.filter((f) => f.count > 0);
};
