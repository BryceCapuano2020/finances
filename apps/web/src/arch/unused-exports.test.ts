import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

// Where the build starts: index.html loads main.tsx and boot/plugin.ts bundles boot/entry.ts.
const ENTRIES = ["main.tsx", "boot/entry.ts"];
// Chart pieces that docs/batch-4.md asks the module to export before a screen draws them.
const PLANNED = ["charts/HeatCells.tsx"];

// Names that once had a user only in tests. Each must stay private or gain a real user.
const NAMES: Record<string, string[]> = {
  "components/lazyPart.tsx": ["RETRY_AFTER_MS"],
  "hooks/useGradual.ts": ["FIRST", "nextCount"],
  "lib/activity.ts": ["rowView"],
  "lib/cashflowState.ts": ["initialFlowState"],
  "lib/chartScale.ts": ["axisTicks"],
  "lib/compare.ts": ["referencePoint"],
  "lib/dates.ts": ["inDaysLabel"],
  "lib/hero.ts": ["calendarMonthOf"],
  "lib/investments.ts": ["returnMeasurable"],
  "lib/netWorthQuery.ts": ["netWorthPath"],
  "lib/paybacks.ts": ["chargesBefore"],
  "lib/reload.ts": ["watchLeaving", "reloadOnce", "reloadOnceOnline"],
  "lib/syncRuns.ts": ["runCounts"],
  "screens/CashFlowScreen.tsx": ["CashFlowScreen"],
  "telemetry/inputs.ts": ["shortcutOf", "declares", "resolveShortcut"],
  "telemetry/interactions.ts": ["toInteractions"],
  "telemetry/observe.ts": ["createInteractionCollector"],
  "telemetry/session.ts": ["SESSION_KEY", "sessionIdIn"],
  "telemetry/trace.ts": ["REQUEST_WINDOW_MS", "ERROR_WINDOW_MS"],
};

// arch/ holds the checks themselves.
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !/\.(test|d)\.tsx?$/.test(file) && !file.startsWith("arch/"),
);
const read = (file: string) => readFileSync(join(SRC, file), "utf8");

const imports = (file: string): string[] =>
  [...read(file).matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"'?]+)/g)].map((m) =>
    relative(SRC, join(SRC, dirname(file), m[1] ?? "")),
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
        .filter((name) => {
          if (!existsSync(join(SRC, file))) return false;
          const exported = new RegExp(`export (const|function|class) ${name}\\b`);
          const used = new RegExp(`import[^;]*\\b${name}\\b[^;]*from`);
          return exported.test(read(file)) && !sources.some((other) => used.test(read(other)));
        })
        .map((name) => `${file} ${name}`),
    );
    expect(unused).toEqual([]);
  });
});
