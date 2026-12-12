# Batch 4 contract

Navigation becomes four rooms, a year strip picks the period, and every chart comes from one module.

## Workstreams

| Workstream | Owns | Delivers |
|---|---|---|
| Core | `packages/core/src/period/**`, new exports in `packages/core/src/index.ts` | Period math, period compare, year strip data, room figures |
| Charts | `apps/web/src/charts/**`, `SpendChart.tsx`, `HoverChart.tsx`, `Sankey.tsx`, `NetWorthChart.tsx`, and any other file that draws chart SVG | One chart module, every chart moved onto it, a check |
| Rooms | `apps/web/src/components/{Sidebar,TabBar,nav}*`, `apps/web/src/App.tsx`, `apps/web/src/router.ts`, `apps/web/src/lib/hashRoute.ts`, `apps/web/src/screens/settings/**`, route e2e tests | Rooms, Settings, redirects, deleting the old nav |
| Lead | `docs/**`, root config, the review inbox, the strip and live sidebar wiring | Contract, merges, final wiring |

A workstream that needs a change outside its paths stops and says so in its PR.

## Core API

```ts
export type PeriodKind = "day" | "week" | "month" | "year";
export interface Period { kind: PeriodKind; start: IsoDate; end: IsoDate }
export const periodOf: (kind: PeriodKind, date: IsoDate) => Period;
export const shiftPeriod: (period: Period, steps: number) => Period;
export const periodParam: (period: Period) => string;
export const parsePeriod: (param: string | null, today: IsoDate) => Period;
export const periodContains: (period: Period, date: IsoDate) => boolean;

export type CompareTo = "usual" | "previous" | "lastYear";
export const comparePeriod: (
  snapshot: Snapshot, period: Period, today: IsoDate, to: CompareTo,
) => PaceComparison;
export const periodCompareAvailability: (
  snapshot: Snapshot, period: Period, today: IsoDate,
) => Record<CompareTo, boolean>;

export type Shade = 0 | 1 | 2 | 3 | 4;
export interface StripDay { date: IsoDate; spentCents: Cents; shade: Shade; future: boolean }
export const yearStrip: (snapshot: Snapshot, year: number, today: IsoDate) => StripDay[];

export interface RoomFigures {
  spending: { spentCents: Cents; heat: Shade[] };
  review: { count: number; doneFraction: number };
  plan: { flexLeftCents: Cents; usedFraction: number };
  wealth: { netWorthCents: Cents; line: Cents[] };
}
export const roomFigures: (snapshot: Snapshot, today: IsoDate) => RoomFigures;
```

- Weeks start on Monday. `end` is inclusive. `periodParam` gives `month:2026-12-01`. `parsePeriod` falls back to the month of `today`.
- `comparePeriod` counts all spending in the period up to `today`, against the usual for that kind, the previous one, or the same one last year.
- `yearStrip` returns every day of `year`, shaded with the month calendar's thresholds.
- `roomFigures` uses the month of `today`. Heat is the last 14 days. The wealth line is month-end net worth for the last 12 months.
- The year strip sets the period. A day cell, a week bar or a month label picks that period, and the control picks the kind. The hero compares the period to usual, the previous one or the same one last year.

## Routes

| Room | Paths |
|---|---|
| Spending | `/spending`, `/spending/transactions` |
| Plan | `/plan` (budget and bills), `/plan/goals`, `/plan/cash-flow` |
| Wealth | `/wealth` |
| Review | `/review` |
| Settings | `/settings/categories`, `/settings/rules`, `/settings/connections` |

Old paths redirect and keep their query: `/` and `/insights` to `/spending`, `/transactions` to `/spending/transactions`, `/budget` and `/recurring` to `/plan`, `/goals` to `/plan/goals`, `/cash-flow` to `/plan/cash-flow`, `/accounts` to `/wealth`, and `/categories`, `/rules` and `/connections` to Settings.

The period lives in the hash as `p=`. The year strip shows in Spending and Plan.

## Charts

`apps/web/src/charts/` exports the pieces: plot frame, baseline, scale gridlines, date ticks, Today rule, line, area, dashed reference line, end dot, direct labels, heat cells and sparkline. Screens compose them and draw no SVG of their own. A test fails on chart SVG outside the module. The anchored look in the chart language mock waits for the owner's yes, so the module keeps today's look until then.
