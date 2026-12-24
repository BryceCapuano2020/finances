import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

// Where the build starts: index.html loads main.tsx and boot/plugin.ts bundles boot/entry.ts.
const ENTRIES = ["main.tsx", "boot/entry.ts"];
// Chart pieces that docs/batch-4.md asks the module to export before a screen draws them.
const PLANNED = ["charts/HeatCells.tsx"];

// Names that once had a user only in tests. Each must stay private or gain a real user.
const NAMES: Record<string, string[]> = {
  "api.ts": ["NetworkError", "REQUEST_TIMEOUT_MS"],
  "charts/Marks.tsx": ["Baseline"],
  "components/lazyPart.tsx": ["RETRY_AFTER_MS"],
  "hooks/useGradual.ts": ["FIRST", "nextCount"],
  "lib/activity.ts": ["rowView"],
  "lib/bankSync.ts": ["createBankSync"],
  "lib/cashflowState.ts": ["initialFlowState"],
  "lib/chartScale.ts": ["axisTicks"],
  "lib/compare.ts": ["referencePoint"],
  "lib/dates.ts": ["inDaysLabel"],
  "lib/hero.ts": ["calendarMonthOf"],
  "lib/investments.ts": ["returnMeasurable"],
  "lib/merchant.ts": ["asMerchant"],
  "lib/netWorthQuery.ts": ["netWorthPath"],
  "lib/paybacks.ts": ["chargesBefore"],
  "lib/plaid.ts": ["needsAttention", "syncedAgo"],
  "lib/plaidFlow.ts": ["LINK_START_FAILED"],
  "lib/reload.ts": ["watchLeaving", "reloadOnce", "reloadOnceOnline"],
  "lib/syncRuns.ts": ["runCounts"],
  "lib/syncStatus.ts": ["latestSyncFailed"],
  "screens/CashFlowScreen.tsx": ["CashFlowScreen"],
  "telemetry/inputs.ts": ["shortcutOf", "declares", "resolveShortcut"],
  "telemetry/interactions.ts": ["toInteractions"],
  "telemetry/observe.ts": ["createInteractionCollector"],
  "telemetry/session.ts": ["SESSION_KEY", "sessionIdIn"],
  "telemetry/trace.ts": ["REQUEST_WINDOW_MS", "ERROR_WINDOW_MS"],
};

// arch/ holds the checks themselves and their test data.
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !/\.(test|d)\.tsx?$/.test(file) && !file.startsWith("arch/"),
);
// A commented-out import or export does not count.
const read = (file: string) =>
  readFileSync(join(SRC, file), "utf8")
    .replace(/^\s*\/\*[\s\S]*?\*\//gm, "")
    .replace(/^\s*\/\/.*$/gm, "");

const resolve = (from: string, path = "") => relative(SRC, join(SRC, dirname(from), path));

const imports = (file: string): string[] =>
  [...read(file).matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"'?]+)/g)].map((m) =>
    resolve(file, m[1]),
  );

const isExported = (file: string, name: string) =>
  new RegExp(
    `^export (default )?(async )?(const|let|var|function\\*?|class) ${name}\\b|^export \\{[^}]*\\b${name}\\b`,
    "m",
  ).test(read(file));

// Whether `other` takes `name` from `file` itself. The same name from another module is no use.
const takes = (other: string, file: string, name: string) =>
  [...read(other).matchAll(/(?:import|export)\b[^;{]*\{([^}]*)\}\s*from\s*["'](\.[^"']+)/g)].some(
    (m) => resolve(other, m[2]) === file && new RegExp(`\\b${name}\\b`).test(m[1] ?? ""),
  );

describe("web source has a user outside tests", () => {
  it("every file is imported by one that is not a test", () => {
    const imported = new Set([...sources, "../vite.config.ts"].flatMap(imports));
    const unused = sources.filter(
      (file) => !imported.has(file) && !ENTRIES.includes(file) && !PLANNED.includes(file),
    );
    expect(unused).toEqual([]);
  });

  it("no listed name is exported only for tests", () => {
    const unused = Object.entries(NAMES).flatMap(([file, names]) =>
      names
        .filter(
          (name) => isExported(file, name) && !sources.some((other) => takes(other, file, name)),
        )
        .map((name) => `${file} ${name}`),
    );
    expect(unused).toEqual([]);
  });
});
