import type { Rule } from "../domain.ts";

export const demoRules = (): Rule[] => [
  {
    id: "rule1",
    criteria: { merchant: { op: "eq", value: "Harbor Ramen" } },
    actions: { setCategoryId: "restaurants" },
  },
  {
    id: "rule1b",
    criteria: { merchant: { op: "eq", value: "Harbor Ramen" } },
    actions: { setCategoryId: "restaurants" },
  },
  {
    id: "rule2",
    criteria: { merchant: { op: "contains", value: "Coffee" } },
    actions: { setCategoryId: "coffee" },
  },
  {
    id: "rule3",
    criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
    actions: { setCategoryId: "gym" },
  },
  {
    id: "rule3b",
    criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
    actions: { setCategoryId: "shopping", addTags: ["work"] },
  },
  {
    id: "rule6",
    criteria: { merchant: { op: "eq", value: "Sam Rivera" }, accountIds: ["checking"] },
    actions: { paybackCategoryId: "restaurants" },
  },
  {
    id: "rule5",
    criteria: { merchant: { op: "eq", value: "Old Cafe" } },
    actions: { setCategoryId: "coffee" },
  },
  {
    id: "rule6b",
    criteria: { merchant: { op: "contains", value: "Bookshop" } },
    actions: { setCategoryId: "shopping", hide: true },
  },
  {
    id: "rule7",
    criteria: { merchant: { op: "eq", value: "Corner Market" } },
    actions: { setCategoryId: "groceries" },
  },
];
