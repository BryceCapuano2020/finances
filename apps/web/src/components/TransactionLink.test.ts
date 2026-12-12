import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

const OWN_ACTION = new Set([
  "screens/transactions/TxRow.tsx",
  "screens/transactions/Panel.tsx",
  "screens/transactions/RuleOffer.tsx",
  "screens/review/Card.tsx",
  "screens/review/Next.tsx",
  "screens/review/Candidates.tsx",
  "screens/budget/FixedChecklist.tsx",
]);

const screens = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screens(path);
    return entry.name.endsWith(".tsx") && !entry.name.includes(".test.") ? [path] : [];
  });

describe("transaction rows", () => {
  it("open their transaction wherever a merchant is shown", () => {
    const bare = screens(SRC)
      .map((path) => relative(SRC, path))
      .filter((file) => !OWN_ACTION.has(file))
      .filter((file) => {
        const source = readFileSync(join(SRC, file), "utf8");
        return /\{\w+\.merchant\}/.test(source) && !source.includes("<TransactionLink");
      });
    expect(bare).toEqual([]);
  });
});
