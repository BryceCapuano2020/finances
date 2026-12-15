import type { Goal } from "../domain.ts";

export const demoGoals = (): Goal[] => [
  {
    id: "g1",
    name: "Emergency fund",
    targetCents: 2_400_000,
    currentCents: 1_680_000,
    monthlyPlannedCents: 100_000,
  },
  {
    id: "g2",
    name: "Trip fund",
    targetCents: 400_000,
    currentCents: 110_000,
    monthlyPlannedCents: 30_000,
    targetMonth: "2031-10",
  },
  {
    id: "g3",
    name: "Down payment",
    targetCents: 6_000_000,
    currentCents: 1_950_000,
    monthlyPlannedCents: 150_000,
    targetMonth: "2033-03",
  },
  {
    id: "g4",
    name: "New laptop",
    targetCents: 300_000,
    currentCents: 0,
    monthlyPlannedCents: 0,
    accountIds: ["savings"],
  },
];
